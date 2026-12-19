import { describe, expect, it } from "vite-plus/test";
import { Uri, type ExtensionContext, type TextDocument, type WebviewPanel } from "vscode";
import { MarkdownInlineProvider } from "./MarkdownInlineProvider";
import { FAST_OPEN_MAX_CHARS, prefixMarkdownForFastOpen } from "./webviewInitialState";

function bootFrom(html: string): { content: string; contentComplete?: boolean } {
    const match = /id="inline-md-state" content="([^"]*)"/.exec(html);
    if (!match?.[1]) {
        throw new Error("Missing editor state");
    }
    return JSON.parse(decodeURIComponent(match[1])) as {
        content: string;
        contentComplete?: boolean;
    };
}

function textDocument(text: string): { document: TextDocument; fullReads(): number } {
    const starts = [0];
    for (let index = 0; index < text.length; index += 1) {
        if (text.charCodeAt(index) === 10) {
            starts.push(index + 1);
        }
    }
    const positionAt = (offset: number): { line: number; character: number } => {
        const bounded = Math.max(0, Math.min(offset, text.length));
        let line = 0;
        while (line + 1 < starts.length && (starts[line + 1] ?? 0) <= bounded) {
            line += 1;
        }
        return { line, character: bounded - (starts[line] ?? 0) };
    };
    let fullReads = 0;
    const document = {
        uri: Uri.file("/proj/readme.md"),
        version: 1,
        lineCount: starts.length,
        fullReads: () => fullReads,
        lineAt(line: number) {
            const next = starts[line + 1];
            const endOffset = next === undefined ? text.length : next - 1;
            return { range: { start: { line, character: 0 }, end: positionAt(endOffset) } };
        },
        offsetAt(position: { line: number; character: number }) {
            return (starts[position.line] ?? 0) + position.character;
        },
        positionAt,
        getText(range?: {
            start: { line: number; character: number };
            end: { line: number; character: number };
        }) {
            if (!range) {
                fullReads += 1;
                return text;
            }
            const start = (starts[range.start.line] ?? 0) + range.start.character;
            const end = (starts[range.end.line] ?? 0) + range.end.character;
            return text.slice(start, end);
        },
    };
    return { document: document as unknown as TextDocument, fullReads: () => fullReads };
}

function panel(): { html: string[]; view: WebviewPanel } {
    const html: string[] = [];
    const view = {
        viewColumn: 1,
        active: true,
        dispose: () => undefined,
        onDidDispose: () => ({ dispose: () => undefined }),
        webview: {
            options: {},
            cspSource: "csp",
            asWebviewUri: () => ({ toString: () => "vscode-webview://editor" }),
            set html(value: string) {
                html.push(value);
            },
            onDidReceiveMessage: () => ({ dispose: () => undefined }),
            postMessage: () => Promise.resolve(true),
        },
    };
    return { html, view: view as unknown as WebviewPanel };
}

describe("MarkdownInlineProvider open", () => {
    it("puts a short file in the first html", async () => {
        const text = "# Hello\n";
        const { document } = textDocument(text);
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(document, opened.view, {
            isCancellationRequested: false,
            onCancellationRequested: () => ({ dispose: () => undefined }),
        });

        const html = opened.html[0] ?? "";
        const boot = bootFrom(html);
        expect(boot.content).toBe(text);
        expect(boot.contentComplete).toBe(true);
        expect(html).toContain('name="inline-md-style"');
        expect(html).not.toMatch(/<link\s+rel="stylesheet"/);
        expect(html).toContain(".inline-md-root.inline-md-booting");
        expect(html).toContain("overflow: hidden");
        expect(html).toContain(".inline-md-column");
        expect(html).toMatch(/\.inline-md-column\s*\{[^}]*width:\s*75%/);
    });

    it("puts only the fast-open prefix of a long file in the first html", async () => {
        const text = `${"a".repeat(FAST_OPEN_MAX_CHARS + 4096)}\nrest of the file\n`;
        const { document, fullReads } = textDocument(text);
        const opened = panel();

        await new MarkdownInlineProvider({
            extensionUri: Uri.file("/ext"),
        } as ExtensionContext).resolveCustomTextEditor(document, opened.view, {
            isCancellationRequested: false,
            onCancellationRequested: () => ({ dispose: () => undefined }),
        });

        const boot = bootFrom(opened.html[0] ?? "");
        expect(boot.content).toBe(prefixMarkdownForFastOpen(text));
        expect(boot.content.length).toBeLessThanOrEqual(FAST_OPEN_MAX_CHARS + 1);
        expect(boot.contentComplete).toBe(false);
        expect(fullReads()).toBe(0);
    });
});
