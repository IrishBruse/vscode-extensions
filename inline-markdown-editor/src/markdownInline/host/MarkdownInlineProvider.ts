import {
    CancellationToken,
    CustomEditorDiffDocuments,
    CustomEditorSideBySideDiffWebviewPanels,
    CustomTextEditorProvider,
    ExtensionContext,
    Range,
    Selection,
    TextDocument,
    TextEditorRevealType,
    Uri,
    Webview,
    WebviewPanel,
    WorkspaceEdit,
    commands,
    env,
    window,
    workspace,
} from "vscode";
import { Commands } from "../../constants";
import {
    getMarkdownInlineEditorColors,
    markdownInlineEditorColorsCssVars,
} from "./markdownInlineEditorColors";
import { listItemGapEnabled } from "./listItemGap";
import { diffPaintSummary, logDiff } from "../lib/diff/debug";
import {
    paintForModified,
    paintForOriginal,
    textLineChanges,
    type DiffPaint,
} from "../lib/diff/lineChanges";
import {
    activeTabInputForView,
    hasExplicitTextEditorTab,
    hasIndependentStandaloneMarkdownTab,
    hasStandaloneMarkdownTab,
    isMarkdownDiffTabInput,
    isStandaloneMarkdownTabInput,
    markdownDiffPeer,
    markdownDiffTabSnapshot,
    sameMarkdownResource,
} from "./markdownDiffPeer";
import { isDirectMarkdownEditUri } from "./shouldUseMarkdownCustomEditor";
import {
    FAST_OPEN_MAX_CHARS,
    isSkillMarkdownPath,
    prefixMarkdownForFastOpen,
} from "./webviewInitialState";
import { lineForHeadingFragment } from "../lib/markdown/link/fragment";
import { syncInlineMarkdownEditorActiveContext } from "./inlineMarkdownEditorActive";
import {
    getFocusedInlineMarkdownUri,
    noteFocusedInlineMarkdownDocument,
    noteOpenInlineMarkdownDocument,
    onOpenInlineMarkdownDocumentsChange,
} from "./openInlineMarkdownDocuments";

export const MARKDOWN_INLINE_VIEW_TYPE = "inline-markdown-editor.markdownInline";

const webviewRevealByDocumentUri = new Map<string, (line: number) => void>();

function getNonce(): string {
    let text = "";
    const possible = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}

function clampOffset(offset: number, length: number): number {
    const whole = Math.trunc(offset);
    if (whole < 0) {
        return 0;
    }
    if (whole > length) {
        return length;
    }
    return whole;
}

class AuthenticatedWebview {
    readonly #messageSecret = crypto.randomUUID();

    constructor(readonly webview: Webview) {}

    get messageSecret(): string {
        return this.#messageSecret;
    }

    postMessage(message: object): Thenable<boolean> {
        return this.webview.postMessage({ ...message, messageSecret: this.#messageSecret });
    }
}

interface EditorBoot {
    readonly content: string;
    readonly documentVersion: number;
    readonly readOnly: boolean;
    readonly scrollSync: boolean;
    readonly contentComplete: boolean;
    readonly listItemGap: boolean;
    readonly diff?: DiffPaint;
}

function getEditorHtml(
    documentUri: Uri,
    webview: Webview,
    extensionUri: Uri,
    messageSecret: string,
    boot: EditorBoot,
): string {
    const mediaRoot = Uri.joinPath(extensionUri, "media", "markdownInline");
    const scriptUri = webview.asWebviewUri(Uri.joinPath(mediaRoot, "editor.js"));
    const styleUri = webview.asWebviewUri(Uri.joinPath(mediaRoot, "editor.css"));
    const workerUri = webview.asWebviewUri(Uri.joinPath(mediaRoot, "editor.worker.js"));
    const baseUri = webview.asWebviewUri(documentUri);
    const nonce = getNonce();
    const initialState = encodeURIComponent(
        JSON.stringify({
            content: boot.content,
            documentVersion: boot.documentVersion,
            readonly: boot.readOnly,
            scrollSync: boot.scrollSync,
            contentComplete: boot.contentComplete,
            listItemGap: boot.listItemGap,
            diff: boot.diff,
            documentUrl: baseUri.toString(),
            skillFrontMatter: isSkillMarkdownPath(documentUri.path),
        }),
    );
    const colorVars = markdownInlineEditorColorsCssVars(getMarkdownInlineEditorColors());

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="Content-Security-Policy"
        content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; img-src ${webview.cspSource} https: data:; script-src 'nonce-${nonce}' ${webview.cspSource}; worker-src ${webview.cspSource};" />
    <meta name="inline-md-message-secret" content="${messageSecret}" />
    <meta name="inline-md-worker" content="${workerUri.toString().replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" />
    <meta name="inline-md-style" content="${styleUri.toString().replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" />
    <meta id="inline-md-state" content="${initialState}" />
    <base href="${baseUri.toString()}" />
    <style>
        :root {
            ${colorVars}
            --ib-md-diff-inserted: rgba(155, 185, 85, 0.3);
            --ib-md-diff-removed: rgba(255, 0, 0, 0.3);
        }
        html,
        body,
        #editor {
            box-sizing: border-box;
            width: 100%;
            height: 100%;
            margin: 0;
            padding: 0;
            overflow: hidden;
            background: var(--vscode-editor-background, #1e1e1e);
            color: var(--vscode-editor-foreground, #d4d4d4);
            font-family: var(
                --vscode-editor-font-family,
                ui-monospace,
                SFMono-Regular,
                Menlo,
                Consolas,
                monospace
            );
            font-size: var(--vscode-editor-font-size, 14px);
        }
        .inline-md-root.inline-md-booting {
            opacity: 0;
            pointer-events: none;
        }
        /* Keep in sync with lib/styles/layout/document.css (column width before editor.css loads). */
        .inline-md-root {
            container-type: inline-size;
            container-name: inline-md-editor;
            position: relative;
            overflow: hidden;
            box-sizing: border-box;
            width: 100%;
            height: 100%;
        }
        .inline-md-column {
            position: relative;
            box-sizing: border-box;
            width: 75%;
            max-width: 100%;
            height: 100%;
            margin-inline: auto;
            overflow: hidden;
        }
        @container inline-md-editor (max-width: 720px) {
            .inline-md-column {
                width: 100%;
            }
        }
        /* Keep cell metrics in sync with markdown/table/table.css before editor.css loads. */
        .inline-md-table th,
        .inline-md-table td {
            box-sizing: border-box;
            padding: 0 0.5em;
            border: none;
            border-left: 2px solid var(--vscode-editorWidget-border, #3c3c3c);
            white-space: nowrap;
        }
        .inline-md-table th:last-child,
        .inline-md-table td:last-child {
            border-right: 2px solid var(--vscode-editorWidget-border, #3c3c3c);
        }
        .inline-md-table tbody tr:not(.inline-md-table-rule) td {
            background-image: linear-gradient(
                var(--vscode-editorWidget-border, #3c3c3c),
                var(--vscode-editorWidget-border, #3c3c3c)
            );
            background-repeat: no-repeat;
            background-position: bottom;
            background-size: 100% 1px;
            background-origin: border-box;
            background-clip: border-box;
        }
        .inline-md-table table {
            border-collapse: separate;
            border-spacing: 0;
            table-layout: auto;
        }
    </style>
    <title>Inline Markdown (ib-utilities)</title>
</head>
<body>
    <div id="editor"></div>
    <script nonce="${nonce}" type="module" src="${scriptUri.toString()}"></script>
</body>
</html>`;
}

function resolveMarkdownLinkTarget(href: string, documentUri: Uri): Uri {
    const hashIndex = href.indexOf("#");
    const pathPart = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
    const baseDir = Uri.joinPath(documentUri, "..");
    const targetPath = pathPart.length > 0 ? pathPart : (documentUri.path.split("/").pop() ?? "");
    return Uri.joinPath(baseDir, ...targetPath.split("/").filter(Boolean));
}

function fastOpenDocument(document: TextDocument): { content: string; complete: boolean } {
    const length = document.offsetAt(document.lineAt(document.lineCount - 1).range.end);
    if (length <= FAST_OPEN_MAX_CHARS) {
        return { content: document.getText(), complete: true };
    }
    const probeEnd = document.positionAt(Math.min(length, FAST_OPEN_MAX_CHARS + 1));
    const probe = document.getText(new Range(0, 0, probeEnd.line, probeEnd.character));
    return { content: prefixMarkdownForFastOpen(probe), complete: false };
}

function textForUri(uri: Uri): string | undefined {
    for (const document of workspace.textDocuments ?? []) {
        if (sameMarkdownResource(document.uri, uri)) {
            return document.getText();
        }
    }
    return undefined;
}

function diffPaintFor(
    document: TextDocument,
    peer: { readonly role: "original" | "modified"; readonly other: Uri },
): DiffPaint | undefined {
    const otherText = textForUri(peer.other);
    if (otherText === undefined) {
        logDiff("host.paint.peer-text-missing", {
            uri: document.uri.toString(),
            role: peer.role,
            other: peer.other.toString(),
        });
        return undefined;
    }
    const ownText = document.getText();
    const changes = textLineChanges(
        peer.role === "original" ? ownText : otherText,
        peer.role === "modified" ? ownText : otherText,
    );
    const paint =
        peer.role === "original" ? paintForOriginal(changes) : paintForModified(changes, false);
    logDiff("host.paint", {
        uri: document.uri.toString(),
        role: peer.role,
        ownLines: ownText.split("\n").length,
        otherLines: otherText.split("\n").length,
        ...diffPaintSummary(paint),
    });
    return paint;
}

function fragmentFromHref(href: string): string | undefined {
    const hashIndex = href.indexOf("#");
    if (hashIndex < 0) {
        return undefined;
    }
    const fragment = href.slice(hashIndex + 1);
    return fragment.length > 0 ? fragment : undefined;
}

async function revealDocumentLine(doc: TextDocument, line: number, column = 0): Promise<void> {
    await window.showTextDocument(doc);
    const reveal = webviewRevealByDocumentUri.get(doc.uri.toString());
    if (reveal) {
        reveal(line);
        return;
    }
    const editor = window.activeTextEditor;
    if (!editor || editor.document.uri.toString() !== doc.uri.toString()) {
        return;
    }
    const safeLine = Math.min(line, doc.lineCount - 1);
    const position = doc.lineAt(safeLine).range.start.with(undefined, column);
    editor.selection = new Selection(position, position);
    editor.revealRange(new Range(position, position), TextEditorRevealType.InCenter);
}

async function openMarkdownLink(href: string, documentUri: Uri): Promise<void> {
    if (/^https?:\/\//i.test(href)) {
        await env.openExternal(Uri.parse(href));
        return;
    }

    const target = resolveMarkdownLinkTarget(href, documentUri);
    const fragment = fragmentFromHref(href);

    if (fragment) {
        const lineMatch = /^L(\d+)(?:,(\d+))?$/.exec(fragment);
        if (lineMatch) {
            const line = Math.max(0, Number(lineMatch[1]) - 1);
            const column = lineMatch[2] !== undefined ? Math.max(0, Number(lineMatch[2]) - 1) : 0;
            const doc = await workspace.openTextDocument(target);
            await revealDocumentLine(doc, line, column);
            return;
        }
        let doc: TextDocument;
        try {
            doc = await workspace.openTextDocument(target);
        } catch {
            await commands.executeCommand("vscode.open", target);
            return;
        }
        const line = lineForHeadingFragment(doc.getText(), fragment);
        if (line !== undefined) {
            await revealDocumentLine(doc, line);
            return;
        }
    }

    await commands.executeCommand("vscode.open", target);
}

export class MarkdownInlineProvider implements CustomTextEditorProvider {
    constructor(private readonly context: ExtensionContext) {}

    async resolveCustomTextEditor(
        document: TextDocument,
        webviewPanel: WebviewPanel,
        token: CancellationToken,
    ): Promise<void> {
        if (token.isCancellationRequested) {
            return;
        }
        const blockDiffPeer = hasExplicitTextEditorTab(document.uri);
        const viewColumn = webviewPanel.viewColumn;
        const panelLive = { active: webviewPanel.active, disposed: false };
        const paintsDiff = (): boolean => {
            if (blockDiffPeer || panelLive.disposed) {
                return false;
            }
            const activeInput = activeTabInputForView(viewColumn);
            if (panelLive.active && activeInput !== undefined) {
                if (isStandaloneMarkdownTabInput(activeInput, document.uri, viewColumn)) {
                    return false;
                }
                if (isMarkdownDiffTabInput(activeInput, document.uri)) {
                    return markdownDiffPeer(document.uri, viewColumn) !== undefined;
                }
            }
            if (
                hasIndependentStandaloneMarkdownTab(document.uri, viewColumn) &&
                (!panelLive.active || activeInput === undefined)
            ) {
                return false;
            }
            return markdownDiffPeer(document.uri, viewColumn) !== undefined;
        };
        const peer = paintsDiff() ? markdownDiffPeer(document.uri, viewColumn) : undefined;
        const standalone = hasStandaloneMarkdownTab(document.uri);
        logDiff("host.resolve-editor", {
            uri: document.uri.toString(),
            standalone,
            blockDiffPeer,
            peerRole: peer?.role ?? null,
            peerOther: peer?.other.toString() ?? null,
            tabs: markdownDiffTabSnapshot(),
        });
        this.openEditor(document, webviewPanel, {
            readOnly: peer?.role === "original" || !isDirectMarkdownEditUri(document.uri),
            scrollSync: false,
            diff: blockDiffPeer
                ? undefined
                : () => {
                      if (!paintsDiff()) {
                          return undefined;
                      }
                      const activePeer = markdownDiffPeer(document.uri, viewColumn);
                      return activePeer ? diffPaintFor(document, activePeer) : undefined;
                  },
            panelLive,
        });
    }

    async resolveCustomTextEditorInlineDiff(
        documents: CustomEditorDiffDocuments<TextDocument>,
        webviewPanel: WebviewPanel,
        token: CancellationToken,
    ): Promise<void> {
        if (token.isCancellationRequested) {
            return;
        }
        const changes = () =>
            textLineChanges(documents.original.getText(), documents.modified.getText());
        this.openEditor(documents.modified, webviewPanel, {
            readOnly: !isDirectMarkdownEditUri(documents.modified.uri),
            scrollSync: false,
            alsoWatch: documents.original.uri,
            diff: () => paintForModified(changes(), true),
        });
    }

    async resolveCustomTextEditorSideBySideDiff(
        documents: CustomEditorDiffDocuments<TextDocument>,
        webviewPanels: CustomEditorSideBySideDiffWebviewPanels,
        token: CancellationToken,
    ): Promise<void> {
        if (token.isCancellationRequested) {
            return;
        }
        const changes = () =>
            textLineChanges(documents.original.getText(), documents.modified.getText());
        const sides: {
            original?: { reveal(line: number): void };
            modified?: { reveal(line: number): void };
        } = {};
        let scrollFrom: "original" | "modified" | undefined;
        const relay = (role: "original" | "modified", line: number): void => {
            if (scrollFrom && scrollFrom !== role) {
                return;
            }
            scrollFrom = role;
            const current = changes();
            const mapped =
                role === "original"
                    ? (current.originalToModified[line] ?? line)
                    : (current.modifiedToOriginal[line] ?? line);
            const target = role === "original" ? sides.modified : sides.original;
            target?.reveal(mapped);
            setTimeout(() => {
                if (scrollFrom === role) {
                    scrollFrom = undefined;
                }
            }, 80);
        };
        sides.original = this.openEditor(documents.original, webviewPanels.original, {
            readOnly: true,
            scrollSync: true,
            alsoWatch: documents.modified.uri,
            diff: () => paintForOriginal(changes()),
            onScroll: (line) => {
                relay("original", line);
            },
        });
        sides.modified = this.openEditor(documents.modified, webviewPanels.modified, {
            readOnly: !isDirectMarkdownEditUri(documents.modified.uri),
            scrollSync: true,
            alsoWatch: documents.original.uri,
            diff: () => paintForModified(changes(), false),
            onScroll: (line) => {
                relay("modified", line);
            },
        });
    }

    private openEditor(
        document: TextDocument,
        webviewPanel: WebviewPanel,
        options: {
            readonly readOnly: boolean;
            readonly scrollSync: boolean;
            readonly diff?: () => DiffPaint | undefined;
            readonly alsoWatch?: Uri;
            readonly onScroll?: (line: number) => void;
            readonly panelLive?: { active: boolean; disposed: boolean };
        },
    ): { reveal(line: number): void } {
        const mediaRoot = Uri.joinPath(this.context.extensionUri, "media", "markdownInline");
        const editorWebview = new AuthenticatedWebview(webviewPanel.webview);
        const workspaceFolder = workspace.getWorkspaceFolder(document.uri);

        webviewPanel.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                mediaRoot,
                Uri.joinPath(document.uri, ".."),
                ...(workspaceFolder ? [workspaceFolder.uri] : []),
            ],
        };

        let isUpdatingFromWebview = false;
        let editQueue = Promise.resolve();
        let webviewReady = false;
        let htmlContentIsPrefix = false;
        let panelDisposed = false;
        const viewColumn = webviewPanel.viewColumn;
        const panelIsActive = (): boolean => {
            if (panelDisposed) {
                return false;
            }
            try {
                return webviewPanel.active;
            } catch {
                return false;
            }
        };

        const logPostDiff = (
            via: string,
            message: { readonly type: string; readonly diff?: DiffPaint },
        ) => {
            logDiff("host.postMessage", {
                via,
                uri: document.uri.toString(),
                type: message.type,
                hasDiff: message.diff !== undefined,
                ...diffPaintSummary(message.diff),
            });
        };

        const publishDiffPaint = (via: string): void => {
            if (panelDisposed) {
                return;
            }
            const paint = options.diff?.();
            if (htmlContentIsPrefix) {
                htmlContentIsPrefix = false;
                const payload = {
                    type: "update" as const,
                    content: document.getText(),
                    ...(paint ? { diff: paint } : {}),
                };
                logPostDiff(`${via}-update`, payload);
                void editorWebview.postMessage(payload);
                return;
            }
            const payload = paint
                ? { type: "diff" as const, diff: paint }
                : { type: "diff" as const };
            logPostDiff(via, payload);
            void editorWebview.postMessage(payload);
        };

        const renderHtml = () => {
            webviewReady = false;
            const bootPaint = options.diff?.();
            const opened =
                bootPaint !== undefined
                    ? { content: document.getText(), complete: true }
                    : fastOpenDocument(document);
            htmlContentIsPrefix = !opened.complete;
            logDiff("host.boot-html", {
                uri: document.uri.toString(),
                hasDiffFn: bootPaint !== undefined,
                alsoWatch: options.alsoWatch?.toString() ?? null,
                htmlContentIsPrefix,
                ...diffPaintSummary(bootPaint),
            });
            webviewPanel.webview.html = getEditorHtml(
                document.uri,
                webviewPanel.webview,
                this.context.extensionUri,
                editorWebview.messageSecret,
                {
                    content: opened.content,
                    documentVersion: document.version,
                    readOnly: options.readOnly,
                    scrollSync: options.scrollSync,
                    contentComplete: opened.complete,
                    listItemGap: listItemGapEnabled(),
                    diff: bootPaint,
                },
            );
        };

        renderHtml();

        if (panelIsActive()) {
            noteFocusedInlineMarkdownDocument(document.uri);
        }
        if (options.panelLive) {
            options.panelLive.active = panelIsActive();
        }

        const documentUriKey = document.uri.toString();
        webviewRevealByDocumentUri.set(documentUriKey, (line) => {
            void editorWebview.postMessage({ type: "reveal", line });
        });

        const disposables = [
            {
                dispose: () => {
                    webviewRevealByDocumentUri.delete(documentUriKey);
                },
            },
            noteOpenInlineMarkdownDocument(document.uri),
            ...(webviewPanel.onDidChangeViewState
                ? [
                      webviewPanel.onDidChangeViewState(() => {
                          if (panelDisposed) {
                              return;
                          }
                          const active = panelIsActive();
                          if (options.panelLive) {
                              options.panelLive.active = active;
                          }
                          if (active) {
                              noteFocusedInlineMarkdownDocument(document.uri);
                          } else if (
                              getFocusedInlineMarkdownUri()?.toString() === document.uri.toString()
                          ) {
                              noteFocusedInlineMarkdownDocument(undefined);
                          }
                          syncInlineMarkdownEditorActiveContext();
                          if (webviewReady && options.diff) {
                              publishDiffPaint("view-state");
                          }
                      }),
                  ]
                : []),
            onOpenInlineMarkdownDocumentsChange(() => {
                if (panelDisposed || !webviewReady || !options.diff) {
                    return;
                }
                publishDiffPaint("inline-peer-opened");
            }),
            workspace.onDidChangeConfiguration((event) => {
                if (!event.affectsConfiguration("markdownInlineEditor.listItemGap")) {
                    return;
                }
                void editorWebview.postMessage({
                    type: "listItemGap",
                    enabled: listItemGapEnabled(),
                });
            }),
            editorWebview.webview.onDidReceiveMessage(async (message) => {
                if (
                    !message ||
                    typeof message !== "object" ||
                    message.messageSecret !== editorWebview.messageSecret
                ) {
                    return;
                }

                switch (message.type) {
                    case "ready": {
                        webviewReady = true;
                        const paint = options.diff?.();
                        if (htmlContentIsPrefix || message.documentVersion !== document.version) {
                            const payload = {
                                type: "update" as const,
                                content: document.getText(),
                                ...(paint ? { diff: paint } : {}),
                            };
                            logPostDiff("ready-update", payload);
                            await editorWebview.postMessage(payload);
                        } else if (paint) {
                            // Peer text may have been missing at first HTML render.
                            const payload = { type: "diff" as const, diff: paint };
                            logPostDiff("ready-diff", payload);
                            await editorWebview.postMessage(payload);
                        } else {
                            logDiff("host.ready-no-paint", {
                                uri: document.uri.toString(),
                                htmlContentIsPrefix,
                                documentVersion: document.version,
                                webviewVersion: message.documentVersion,
                                hasDiffFn: options.diff?.() !== undefined,
                            });
                        }
                        break;
                    }
                    case "scroll": {
                        if (typeof message.line === "number") {
                            options.onScroll?.(message.line);
                        }
                        break;
                    }
                    case "history": {
                        if (message.command === "undo" || message.command === "redo") {
                            await editQueue;
                            if (panelIsActive()) {
                                await commands.executeCommand(message.command);
                            }
                        }
                        break;
                    }
                    case "openLink": {
                        if (typeof message.href === "string") {
                            await openMarkdownLink(message.href, document.uri);
                        }
                        break;
                    }
                    case "openMermaidPreview": {
                        if (
                            typeof message.openLine !== "number" ||
                            !Number.isFinite(message.openLine)
                        ) {
                            break;
                        }
                        await commands.executeCommand(
                            Commands.OpenMermaidMarkdownPreview,
                            document.uri.toString(),
                            message.openLine,
                        );
                        break;
                    }
                    case "edit": {
                        if (options.readOnly) {
                            break;
                        }
                        const startOffset = message.start;
                        const endOffset = message.endExclusive;
                        const text = message.text;
                        if (
                            typeof startOffset !== "number" ||
                            !Number.isFinite(startOffset) ||
                            typeof endOffset !== "number" ||
                            !Number.isFinite(endOffset) ||
                            typeof text !== "string"
                        ) {
                            break;
                        }
                        editQueue = editQueue.then(async () => {
                            const length = document.getText().length;
                            const start = clampOffset(startOffset, length);
                            const endExclusive = clampOffset(endOffset, length);
                            const edit = new WorkspaceEdit();
                            edit.replace(
                                document.uri,
                                new Range(
                                    document.positionAt(Math.min(start, endExclusive)),
                                    document.positionAt(Math.max(start, endExclusive)),
                                ),
                                text,
                            );
                            isUpdatingFromWebview = true;
                            try {
                                await workspace.applyEdit(edit);
                            } finally {
                                isUpdatingFromWebview = false;
                            }
                        });
                        await editQueue;
                        break;
                    }
                }
            }),
            workspace.onDidChangeTextDocument((event) => {
                if (panelDisposed) {
                    return;
                }
                const own = sameMarkdownResource(event.document.uri, document.uri);
                const peerUri =
                    options.alsoWatch ?? markdownDiffPeer(document.uri, viewColumn)?.other;
                const peer = peerUri ? sameMarkdownResource(event.document.uri, peerUri) : false;
                if ((!own && !peer) || !webviewReady) {
                    return;
                }
                const paint = options.diff?.();
                if (own && isUpdatingFromWebview) {
                    if (options.diff) {
                        publishDiffPaint("change-from-webview");
                    }
                    return;
                }
                if (own) {
                    const payload = {
                        type: "update" as const,
                        content: document.getText(),
                        ...(paint ? { diff: paint } : {}),
                    };
                    logPostDiff("document-change", payload);
                    void editorWebview.postMessage(payload);
                    return;
                }
                if (options.diff) {
                    publishDiffPaint("peer-change");
                }
            }),
            window.tabGroups.onDidChangeTabs(() => {
                if (panelDisposed || !webviewReady || !options.diff) {
                    return;
                }
                publishDiffPaint("tabs-changed");
            }),
            workspace.onDidOpenTextDocument((opened) => {
                if (panelDisposed) {
                    return;
                }
                const peerUri =
                    options.alsoWatch ?? markdownDiffPeer(document.uri, viewColumn)?.other;
                if (
                    !peerUri ||
                    !options.diff ||
                    !webviewReady ||
                    !sameMarkdownResource(opened.uri, peerUri)
                ) {
                    return;
                }
                publishDiffPaint("peer-opened");
            }),
            webviewPanel.onDidDispose(() => {
                panelDisposed = true;
                if (options.panelLive) {
                    options.panelLive.disposed = true;
                    options.panelLive.active = false;
                }
                for (const disposable of disposables) {
                    disposable.dispose();
                }
            }),
        ];

        syncInlineMarkdownEditorActiveContext();

        return {
            reveal(line: number) {
                void editorWebview.postMessage({ type: "reveal", line });
            },
        };
    }
}

export function registerMarkdownInlineEditor(context: ExtensionContext): void {
    context.subscriptions.push(
        window.registerCustomEditorProvider(
            MARKDOWN_INLINE_VIEW_TYPE,
            new MarkdownInlineProvider(context),
            {
                webviewOptions: { retainContextWhenHidden: true },
            },
        ),
    );
}
