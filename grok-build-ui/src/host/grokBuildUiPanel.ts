import { type ExtensionContext, ViewColumn, type WebviewPanel, window } from "vscode";
import { GrokBuildUiSession, getWorkspaceRootPath } from "../grok/grokBuildUiSession";
import type { HostToWebviewMessage } from "../protocol/messages";
import { parseWebviewToHostMessage } from "../protocol/messages";
import { getGrokBuildUiWebviewHtml } from "./webviewHtml";

const VIEW_TYPE = "grok-build-ui.chat";

let panel: WebviewPanel | undefined;
let session: GrokBuildUiSession | undefined;

function post(panelRef: WebviewPanel, message: HostToWebviewMessage): void {
    void panelRef.webview.postMessage(message);
}

function disposeSession(): void {
    session?.dispose();
    session = undefined;
}

async function onWebviewReady(panelRef: WebviewPanel): Promise<void> {
    post(panelRef, { type: "status", text: "Starting Grok…" });
    disposeSession();
    const workspaceRoot = getWorkspaceRootPath();
    session = new GrokBuildUiSession({
        workspaceRoot,
        onAgentMarkdown: (text) => {
            post(panelRef, { type: "agent", text });
        },
    });
    try {
        await session.ensureReady();
        post(panelRef, { type: "status", text: "Ready" });
    } catch (err: unknown) {
        const detail = err instanceof Error ? err.message : String(err);
        post(panelRef, { type: "error", text: detail });
        post(panelRef, { type: "status", text: "Disconnected" });
    }
}

async function onWebviewSend(panelRef: WebviewPanel, text: string): Promise<void> {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
        return;
    }
    post(panelRef, { type: "user", text: trimmed });
    post(panelRef, { type: "status", text: "Thinking…" });
    if (session === undefined) {
        await onWebviewReady(panelRef);
    }
    if (session === undefined) {
        post(panelRef, { type: "error", text: "Grok session is not available." });
        return;
    }
    try {
        await session.sendPrompt(trimmed);
        post(panelRef, { type: "turnComplete" });
        post(panelRef, { type: "status", text: "Ready" });
    } catch (err: unknown) {
        const detail = err instanceof Error ? err.message : String(err);
        post(panelRef, { type: "error", text: detail });
        post(panelRef, { type: "status", text: "Error" });
    }
}

/**
 * Opens or reveals the single Grok Build UI webview panel in an editor column.
 */
export function openGrokBuildUiPanel(context: ExtensionContext): void {
    if (panel !== undefined) {
        panel.reveal(ViewColumn.One);
        return;
    }

    const newPanel = window.createWebviewPanel(VIEW_TYPE, "Grok Build UI", ViewColumn.One, {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [context.extensionUri],
    });

    newPanel.webview.html = getGrokBuildUiWebviewHtml(context.extensionUri, newPanel.webview);

    newPanel.webview.onDidReceiveMessage((raw: unknown) => {
        const message = parseWebviewToHostMessage(raw);
        if (message === undefined) {
            return;
        }
        if (message.type === "ready") {
            void onWebviewReady(newPanel);
            return;
        }
        if (message.type === "send") {
            void onWebviewSend(newPanel, message.text);
        }
    });

    newPanel.onDidDispose(() => {
        panel = undefined;
        disposeSession();
    });

    panel = newPanel;
}
