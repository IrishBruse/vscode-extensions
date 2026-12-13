import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
    Uri,
    workspace,
    type ConfigurationChangeEvent,
    type ExtensionContext,
    type TextDocument,
    type WebviewPanel,
    type WorkspaceConfiguration,
} from "vscode";
import { listItemGapEnabled } from "./listItemGap";
import { MarkdownInlineProvider } from "./MarkdownInlineProvider";

function configuration(value: unknown): WorkspaceConfiguration {
    return {
        get: <T>(_section: string, defaultValue?: T): T | undefined => {
            if (value === undefined) {
                return defaultValue;
            }
            if (defaultValue !== undefined && typeof value !== typeof defaultValue) {
                return defaultValue;
            }
            if (
                typeof value === "boolean" ||
                typeof value === "string" ||
                typeof value === "number"
            ) {
                return value as T;
            }
            return defaultValue;
        },
        has: () => value !== undefined,
        inspect: () => undefined,
        update: () => Promise.resolve(),
    };
}

function configurationValue(value: unknown): void {
    vi.mocked(workspace.getConfiguration).mockReturnValue(configuration(value));
}

describe("listItemGapEnabled", () => {
    afterEach(() => {
        vi.mocked(workspace.getConfiguration).mockReturnValue(configuration({}));
    });

    it("stays on when the setting is missing", () => {
        configurationValue(undefined);
        expect(listItemGapEnabled()).toBe(true);
    });

    it("stays on when the setting is true", () => {
        configurationValue(true);
        expect(listItemGapEnabled()).toBe(true);
    });

    it("turns off only when the setting is false", () => {
        configurationValue(false);
        expect(listItemGapEnabled()).toBe(false);
    });
});

describe("list item gap in the editor", () => {
    afterEach(() => {
        vi.mocked(workspace.getConfiguration).mockReturnValue(configuration({}));
        vi.mocked(workspace.onDidChangeConfiguration).mockReset();
        vi.mocked(workspace.onDidChangeConfiguration).mockReturnValue({ dispose: vi.fn() });
    });

    it("sends the new value when the setting changes", async () => {
        const listeners: Array<(event: ConfigurationChangeEvent) => void> = [];
        vi.mocked(workspace.onDidChangeConfiguration).mockImplementation((listener) => {
            listeners.push(listener);
            return { dispose: vi.fn() };
        });
        configurationValue(true);
        const postMessage = vi.fn();
        const html: string[] = [];
        const panel = {
            viewColumn: 1,
            active: true,
            dispose: vi.fn(),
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
        const document = {
            uri: Uri.file("/proj/readme.md"),
            version: 1,
            getText: () => "Keep\n",
        } as TextDocument;

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditorInlineDiff(
            {
                original: {
                    uri: Uri.from({ scheme: "git", path: "/proj/readme.md" }),
                    version: 1,
                    getText: () => "Keep\n",
                } as TextDocument,
                modified: document,
            },
            panel as unknown as WebviewPanel,
            { isCancellationRequested: false, onCancellationRequested: vi.fn() },
        );

        const match = /id="inline-md-state" content="([^"]*)"/.exec(html[0] ?? "");
        const parsed: unknown = JSON.parse(decodeURIComponent(match?.[1] ?? ""));
        const gapOn =
            typeof parsed === "object" &&
            parsed !== null &&
            "listItemGap" in parsed &&
            parsed.listItemGap === true;
        expect(gapOn).toBe(true);
        configurationValue(false);
        listeners[0]?.({
            affectsConfiguration: (section) => section === "markdownInlineEditor.listItemGap",
        });
        expect(postMessage).toHaveBeenCalledWith(
            expect.objectContaining({ type: "listItemGap", enabled: false }),
        );

        postMessage.mockClear();
        listeners[0]?.({
            affectsConfiguration: () => false,
        });
        expect(postMessage).not.toHaveBeenCalled();
    });
});
