import { describeDiffPaint, diffPaintSummary, logDiff } from "./diff/debug";
import type { DiffPaint } from "./diff/lineChanges";
import { mountInlineEditor } from "./editor";
import { loadDeferredEditorStyles } from "./loadDeferredEditorStyles";
import { tryRevealHeadingFragment } from "./markdown/link/fragment";
import { installWebviewThemeSync, webviewThemeTargets } from "./webviewTheme";

interface VsCodeApi {
    postMessage(message: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

interface BootState {
    content: string;
    documentVersion: number;
    documentUrl: string;
    readonly: boolean;
    skillFrontMatter?: boolean;
    scrollSync?: boolean;
    listItemGap?: boolean;
    diff?: DiffPaint;
}

function isBootState(value: unknown): value is BootState {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const record = value as Record<string, unknown>;
    return (
        typeof record.content === "string" &&
        typeof record.documentVersion === "number" &&
        typeof record.readonly === "boolean" &&
        typeof record.documentUrl === "string"
    );
}

function isColumnSpan(value: unknown): boolean {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const record = value as Record<string, unknown>;
    return (
        typeof record.line === "number" &&
        typeof record.startColumn === "number" &&
        typeof record.endColumn === "number"
    );
}

function isDiffPaint(value: unknown): value is DiffPaint {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const record = value as Record<string, unknown>;
    return (
        (record.kind === "added" || record.kind === "removed") &&
        Array.isArray(record.lines) &&
        record.lines.every((line) => typeof line === "number") &&
        Array.isArray(record.inner) &&
        record.inner.every((span) => isColumnSpan(span)) &&
        Array.isArray(record.removedBlocks) &&
        record.removedBlocks.every((block) => {
            if (typeof block !== "object" || block === null) {
                return false;
            }
            const entry = block as Record<string, unknown>;
            return typeof entry.beforeLine === "number" && typeof entry.text === "string";
        })
    );
}

function readBootState(): BootState {
    const meta = document.querySelector("#inline-md-state");
    if (!(meta instanceof HTMLMetaElement)) {
        throw new Error("Missing inline markdown state");
    }
    const parsed: unknown = JSON.parse(decodeURIComponent(meta.content));
    if (!isBootState(parsed)) {
        throw new Error("Invalid inline markdown state");
    }
    return {
        ...parsed,
        listItemGap: parsed.listItemGap !== false,
    };
}

function readMessageSecret(): string {
    const meta = document.querySelector('meta[name="inline-md-message-secret"]');
    if (!(meta instanceof HTMLMetaElement) || meta.content.length === 0) {
        throw new Error("Missing inline markdown message secret");
    }
    return meta.content;
}

const vscode = acquireVsCodeApi();
const messageSecret = readMessageSecret();
const boot = readBootState();
logDiff("webview.boot", {
    documentVersion: boot.documentVersion,
    readOnly: boot.readonly,
    bootDiffValid: describeDiffPaint(boot.diff) === undefined,
    bootDiffReject: describeDiffPaint(boot.diff) ?? null,
    ...diffPaintSummary(boot.diff),
});
const parent = document.querySelector("#editor");
if (!(parent instanceof HTMLElement)) {
    throw new Error("Missing #editor");
}

const stylesReady = loadDeferredEditorStyles();

const editor = mountInlineEditor(parent, {
    text: boot.content,
    documentUrl: boot.documentUrl,
    readOnly: boot.readonly,
    skillFrontMatter: boot.skillFrontMatter === true,
    listItemGap: boot.listItemGap !== false,
    deferRevealUntil: stylesReady,
    onEdit(edit) {
        vscode.postMessage({
            type: "edit",
            messageSecret,
            start: edit.start,
            endExclusive: edit.endExclusive,
            text: edit.text,
        });
    },
    onHistory(command) {
        vscode.postMessage({
            type: "history",
            messageSecret,
            command,
        });
    },
    onLink(href) {
        if (
            tryRevealHeadingFragment(href, editor.getDocument(), boot.documentUrl, (line) =>
                editor.revealLine(line),
            )
        ) {
            return;
        }
        vscode.postMessage({
            type: "openLink",
            messageSecret,
            href,
        });
    },
    onOpenMermaidPreview(openLine) {
        vscode.postMessage({
            type: "openMermaidPreview",
            messageSecret,
            openLine,
        });
    },
    onVisibleLine: boot.scrollSync
        ? (line) => {
              vscode.postMessage({
                  type: "scroll",
                  messageSecret,
                  line,
              });
          }
        : undefined,
    diff: boot.diff,
    onReady() {
        vscode.postMessage({
            type: "ready",
            messageSecret,
            documentVersion: boot.documentVersion,
        });
    },
});

const stopWebviewThemeSync = installWebviewThemeSync(() => webviewThemeTargets(parent));

window.addEventListener("beforeunload", () => {
    stopWebviewThemeSync();
});

window.addEventListener("message", (event: MessageEvent) => {
    const message: unknown = event.data;
    if (typeof message !== "object" || message === null) {
        return;
    }
    const record = message as Record<string, unknown>;
    if (record.messageSecret !== messageSecret) {
        return;
    }
    if (record.type === "update" && typeof record.content === "string") {
        const diff = isDiffPaint(record.diff) ? record.diff : undefined;
        logDiff("webview.message.update", {
            contentLength: record.content.length,
            hasDiffField: "diff" in record,
            diffValid: diff !== undefined,
            diffReject: diff === undefined ? (describeDiffPaint(record.diff) ?? "cleared") : null,
            ...diffPaintSummary(diff),
        });
        editor.setDocument(record.content);
        editor.setDiff(diff);
        editor.revealEditor();
    }
    if (record.type === "diff") {
        const diff = isDiffPaint(record.diff) ? record.diff : undefined;
        logDiff("webview.message.diff", {
            diffValid: diff !== undefined,
            diffReject: diff === undefined ? (describeDiffPaint(record.diff) ?? "rejected") : null,
            ...diffPaintSummary(diff),
        });
        if (diff) {
            editor.setDiff(diff);
        }
    }
    if (record.type === "reveal" && typeof record.line === "number") {
        editor.revealLine(record.line);
    }
    if (record.type === "listItemGap" && typeof record.enabled === "boolean") {
        editor.setListItemGap(record.enabled);
    }
});
