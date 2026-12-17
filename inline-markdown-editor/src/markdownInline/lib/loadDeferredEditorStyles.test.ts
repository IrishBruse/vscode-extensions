import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { loadDeferredEditorStyles } from "./loadDeferredEditorStyles";

type Listener = EventListenerOrEventListenerObject;

class FakeLink {
    id = "";
    rel = "";
    href = "";
    sheet: object | null = null;
    readonly listeners = new Map<string, Set<Listener>>();

    addEventListener(type: string, listener: Listener): void {
        const set = this.listeners.get(type) ?? new Set();
        set.add(listener);
        this.listeners.set(type, set);
    }

    removeEventListener(type: string, listener: Listener): void {
        this.listeners.get(type)?.delete(listener);
    }

    dispatch(type: string): void {
        for (const listener of this.listeners.get(type) ?? []) {
            if (typeof listener === "function") {
                listener(new Event(type));
                continue;
            }
            listener.handleEvent(new Event(type));
        }
    }
}

class FakeMeta {
    constructor(readonly content: string) {}
}

describe("loadDeferredEditorStyles", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    function stubDom(documentStub: Record<string, unknown>): void {
        vi.stubGlobal("HTMLLinkElement", FakeLink);
        vi.stubGlobal("HTMLMetaElement", FakeMeta);
        vi.stubGlobal("document", documentStub);
    }

    it("resolves immediately when the style meta is missing", async () => {
        const head = { append: vi.fn() };
        stubDom({
            getElementById: () => null,
            querySelector: () => null,
            createElement: () => new FakeLink(),
            head,
        });
        await expect(loadDeferredEditorStyles()).resolves.toBeUndefined();
        expect(head.append).not.toHaveBeenCalled();
    });

    it("injects a stylesheet and resolves on load", async () => {
        const link = new FakeLink();
        const head = { append: vi.fn((node: FakeLink) => node) };
        stubDom({
            getElementById: () => null,
            querySelector: () => new FakeMeta("/editor.css"),
            createElement: (tag: string) => {
                expect(tag).toBe("link");
                return link;
            },
            head,
        });

        const ready = loadDeferredEditorStyles();
        expect(head.append).toHaveBeenCalledWith(link);
        expect(link.id).toBe("inline-md-editor-css");
        expect(link.rel).toBe("stylesheet");
        expect(link.href).toBe("/editor.css");

        let settled = false;
        void ready.then(() => {
            settled = true;
        });
        await Promise.resolve();
        expect(settled).toBe(false);

        link.dispatch("load");
        await expect(ready).resolves.toBeUndefined();
        expect(settled).toBe(true);
    });

    it("resolves on error so a failed stylesheet does not block reveal", async () => {
        const link = new FakeLink();
        stubDom({
            getElementById: () => null,
            querySelector: () => new FakeMeta("/missing.css"),
            createElement: () => link,
            head: { append: vi.fn() },
        });

        const ready = loadDeferredEditorStyles();
        link.dispatch("error");
        await expect(ready).resolves.toBeUndefined();
    });

    it("waits for an existing link that has not loaded yet", async () => {
        const link = new FakeLink();
        link.id = "inline-md-editor-css";
        stubDom({
            getElementById: () => link,
            querySelector: () => null,
            createElement: () => {
                throw new Error("should reuse existing link");
            },
            head: { append: vi.fn() },
        });

        const ready = loadDeferredEditorStyles();
        link.dispatch("load");
        await expect(ready).resolves.toBeUndefined();
    });
});
