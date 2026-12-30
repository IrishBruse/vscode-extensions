import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
    commands,
    TabInputCustom,
    TabInputText,
    Uri,
    window,
    workspace,
    type ExtensionContext,
    type TextDocument,
    type TextDocumentChangeEvent,
    type WebviewPanel,
} from "vscode";
import { MARKDOWN_INLINE_VIEW_TYPE, MarkdownInlineProvider } from "./MarkdownInlineProvider";

const mutableWindow = window as unknown as {
    tabGroups: {
        all: { viewColumn?: number; activeTab?: { input: unknown }; tabs: { input: unknown }[] }[];
        activeTabGroup: { activeTab?: { input: unknown } };
        onDidChangeTabs: ReturnType<typeof vi.fn>;
    };
};
const mutableWorkspace = workspace as unknown as {
    textDocuments: { uri: unknown; getText: () => string }[];
};

function bootFrom(html: string): {
    readonly: boolean;
    content: string;
    diff?: { kind: string; lines: number[] };
} {
    const match = /id="inline-md-state" content="([^"]*)"/.exec(html);
    if (!match?.[1]) {
        throw new Error("Missing editor state");
    }
    return JSON.parse(decodeURIComponent(match[1])) as {
        readonly: boolean;
        content: string;
        diff?: { kind: string; lines: number[] };
    };
}

function messageSecretFrom(html: string): string {
    const match = /name="inline-md-message-secret" content="([^"]*)"/.exec(html);
    if (!match?.[1]) {
        throw new Error("Missing message secret");
    }
    return match[1];
}

function textDocument(uri: Uri, text: string): TextDocument {
    return {
        uri,
        version: 1,
        lineCount: 1,
        getText: () => text,
        lineAt: () => ({ range: { end: { line: 0, character: text.length } } }),
        offsetAt: () => text.length,
    } as unknown as TextDocument;
}

function expectNoNavigationCommands(): void {
    const calls = vi
        .mocked(commands.executeCommand)
        .mock.calls.filter(([command]) => command !== "setContext");
    expect(calls).toEqual([]);
}

function panel(viewColumn = 1): {
    html: string[];
    dispose: ReturnType<typeof vi.fn>;
    postMessage: ReturnType<typeof vi.fn>;
    view: WebviewPanel;
} {
    const html: string[] = [];
    const dispose = vi.fn();
    const postMessage = vi.fn();
    const view = {
        viewColumn,
        active: true,
        dispose,
        onDidDispose: vi.fn(() => ({ dispose: vi.fn() })),
        webview: {
            options: {},
            cspSource: "csp",
            asWebviewUri: () => ({ toString: () => "vscode-webview://editor" }),
            set html(value: string) {
                html.push(value);
            },
            onDidReceiveMessage: vi.fn(() => ({ dispose: vi.fn() })),
            postMessage,
        },
    };
    return { html, dispose, postMessage, view: view as unknown as WebviewPanel };
}

describe("MarkdownInlineProvider git open", () => {
    beforeEach(() => {
        mutableWindow.tabGroups.all = [];
        mutableWindow.tabGroups.activeTabGroup = { activeTab: undefined };
        mutableWorkspace.textDocuments = [];
        vi.mocked(commands.executeCommand).mockClear();
        vi.mocked(workspace.onDidChangeTextDocument).mockReturnValue({ dispose: vi.fn() });
    });

    it("keeps a changed git diff in the inline editor and paints the edit", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const modifiedDocument = textDocument(modified, "work\n");
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [{ tabs: [{ input: { original, modified } }] }];
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(modifiedDocument, opened.view, {
            isCancellationRequested: false,
            onCancellationRequested: vi.fn(),
        });

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.readonly).toBe(false);
        expect(boot.content).toContain("work");
        expect(boot.diff?.kind).toBe("added");
        expect(boot.diff?.lines).toEqual([0]);
        expect(opened.dispose).not.toHaveBeenCalled();
        expectNoNavigationCommands();
    });

    it("keeps the original side of a diff read-only", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [{ tabs: [{ input: { original, modified } }] }];
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(
            textDocument(original, "head\n"),
            opened.view,
            {
                isCancellationRequested: false,
                onCancellationRequested: vi.fn(),
            },
        );

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.readonly).toBe(true);
        expect(boot.diff?.kind).toBe("removed");
        expectNoNavigationCommands();
    });

    it("opens a git history file in the inline editor as read-only", async () => {
        const uri = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(textDocument(uri, "head\n"), opened.view, {
            isCancellationRequested: false,
            onCancellationRequested: vi.fn(),
        });

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.readonly).toBe(true);
        expect(boot.content).toContain("head");
        expect(boot.diff).toBeUndefined();
        expect(opened.dispose).not.toHaveBeenCalled();
        expectNoNavigationCommands();
    });

    it("leaves a standalone inline editor unmarked when a diff tab is also open", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [
            {
                viewColumn: 1,
                tabs: [{ input: new TabInputCustom(modified, MARKDOWN_INLINE_VIEW_TYPE) }],
            },
            {
                viewColumn: 2,
                tabs: [{ input: { original, modified } }],
            },
        ];
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(
            textDocument(modified, "work\n"),
            opened.view,
            {
                isCancellationRequested: false,
                onCancellationRequested: vi.fn(),
            },
        );

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.readonly).toBe(false);
        expect(boot.diff).toBeUndefined();
        expectNoNavigationCommands();
    });

    it("still paints the diff tab when the same file is open as a standalone editor", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [
            {
                viewColumn: 1,
                tabs: [{ input: new TabInputCustom(modified, MARKDOWN_INLINE_VIEW_TYPE) }],
            },
            {
                viewColumn: 2,
                tabs: [{ input: { original, modified } }],
            },
        ];
        const opened = panel(2);

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(
            textDocument(modified, "work\n"),
            opened.view,
            {
                isCancellationRequested: false,
                onCancellationRequested: vi.fn(),
            },
        );

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.diff?.kind).toBe("added");
        expectNoNavigationCommands();
    });

    it("leaves a standalone inline editor unmarked when a diff tab shares the group", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const standalone = { input: new TabInputCustom(modified, MARKDOWN_INLINE_VIEW_TYPE) };
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [
            {
                viewColumn: 1,
                activeTab: standalone,
                tabs: [standalone, { input: { original, modified } }],
            },
        ];
        mutableWindow.tabGroups.activeTabGroup = { activeTab: standalone };
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(
            textDocument(modified, "work\n"),
            opened.view,
            {
                isCancellationRequested: false,
                onCancellationRequested: vi.fn(),
            },
        );

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.diff).toBeUndefined();
        expectNoNavigationCommands();
    });

    it("paints a diff tab that shares a group with a standalone inline editor", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const diffTab = { input: { original, modified } };
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [
            {
                viewColumn: 1,
                activeTab: diffTab,
                tabs: [{ input: new TabInputCustom(modified, MARKDOWN_INLINE_VIEW_TYPE) }, diffTab],
            },
        ];
        mutableWindow.tabGroups.activeTabGroup = { activeTab: diffTab };
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(
            textDocument(modified, "work\n"),
            opened.view,
            {
                isCancellationRequested: false,
                onCancellationRequested: vi.fn(),
            },
        );

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.diff?.kind).toBe("added");
        expectNoNavigationCommands();
    });

    it("leaves a normal editor unmarked when that file is also open as its own tab", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [
            {
                tabs: [{ input: new TabInputText(modified) }, { input: { original, modified } }],
            },
        ];
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(
            textDocument(modified, "work\n"),
            opened.view,
            {
                isCancellationRequested: false,
                onCancellationRequested: vi.fn(),
            },
        );

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.readonly).toBe(false);
        expect(boot.diff).toBeUndefined();
        expectNoNavigationCommands();
    });

    it("ignores panel reads after the webview is disposed", async () => {
        const modified = Uri.file("/proj/readme.md");
        const modifiedDocument = textDocument(modified, "work\n");
        const opened = panel();
        let onDisposed: (() => void) | undefined;
        let onDocumentChanged: ((event: TextDocumentChangeEvent) => unknown) | undefined;
        vi.mocked(opened.view.onDidDispose).mockImplementation((listener: () => void) => {
            onDisposed = listener;
            return { dispose: vi.fn() };
        });
        vi.mocked(workspace.onDidChangeTextDocument).mockImplementation((listener) => {
            onDocumentChanged = listener;
            return { dispose: vi.fn() };
        });

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(modifiedDocument, opened.view, {
            isCancellationRequested: false,
            onCancellationRequested: vi.fn(),
        });

        Object.defineProperty(opened.view, "active", {
            get: () => {
                throw new Error("Webview is disposed");
            },
        });
        Object.defineProperty(opened.view, "viewColumn", {
            get: () => {
                throw new Error("Webview is disposed");
            },
        });

        expect(() => onDisposed?.()).not.toThrow();
        expect(() =>
            onDocumentChanged?.({
                document: modifiedDocument,
                contentChanges: [],
                reason: undefined,
            }),
        ).not.toThrow();
    });

    it("clears diff paint when the diff tab closes after the webview is ready", async () => {
        const modified = Uri.file("/proj/readme.md");
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const modifiedDocument = textDocument(modified, "work\n");
        mutableWorkspace.textDocuments = [
            { uri: modified, getText: () => "work\n" },
            { uri: original, getText: () => "head\n" },
        ];
        mutableWindow.tabGroups.all = [{ tabs: [{ input: { original, modified } }] }];
        let onTabsChanged: (() => void) | undefined;
        mutableWindow.tabGroups.onDidChangeTabs = vi.fn((listener: () => void) => {
            onTabsChanged = listener;
            return { dispose: vi.fn() };
        });
        const opened = panel();
        let readyHandler:
            | ((message: {
                  type: string;
                  documentVersion?: number;
                  messageSecret?: string;
              }) => void)
            | undefined;
        vi.mocked(opened.view.webview.onDidReceiveMessage).mockImplementation(
            (
                listener: (message: {
                    type: string;
                    documentVersion?: number;
                    messageSecret?: string;
                }) => void,
            ) => {
                readyHandler = listener;
                return { dispose: vi.fn() };
            },
        );

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(modifiedDocument, opened.view, {
            isCancellationRequested: false,
            onCancellationRequested: vi.fn(),
        });

        const html = opened.html[0] ?? "";
        expect(bootFrom(html).diff?.lines).toEqual([0]);
        readyHandler?.({
            type: "ready",
            documentVersion: 1,
            messageSecret: messageSecretFrom(html),
        });
        opened.postMessage.mockClear();
        mutableWindow.tabGroups.all = [];
        onTabsChanged?.();

        expect(opened.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "diff" }));
        const clearMessage = opened.postMessage.mock.calls.at(-1)?.[0] as
            | { type: string; diff?: unknown }
            | undefined;
        expect(clearMessage?.type).toBe("diff");
        expect(clearMessage?.diff).toBeUndefined();
    });
});
