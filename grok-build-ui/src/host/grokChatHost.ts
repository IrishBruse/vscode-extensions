import { randomUUID } from "node:crypto";
import { Uri, ViewColumn, type ExtensionContext, type WebviewPanel } from "vscode";
import { window } from "vscode";
import { appendTranscriptChunk, type ChatTranscriptItem } from "../grok/chatTranscript";
import { chatTitle, NEW_CHAT_TITLE } from "../grok/chatTitle";
import { GrokBuildUiSession, getWorkspaceRootPath } from "../grok/grokBuildUiSession";
import { grokErrorDetail } from "../grok/grokAgentConnection";
import type { GrokSessionCatalog, ListedGrokSession } from "../grok/grokSessionCatalog";
import type { HostToWebviewMessage } from "../protocol/messages";
import { parseWebviewToHostMessage } from "../protocol/messages";
import { getGrokBuildUiWebviewHtml } from "./webviewHtml";

const VIEW_TYPE = "grok-build-ui.chat";

export type ChatStatus = "starting" | "working" | "blocked" | "idle" | "error";

export type OpenChatSnapshot = {
    localId: string;
    sessionId: string | undefined;
    title: string;
    status: ChatStatus;
};

type OpenChat = {
    localId: string;
    sessionId: string | undefined;
    loadSessionId: string | undefined;
    title: string;
    status: ChatStatus;
    transcript: ChatTranscriptItem[];
    panel: WebviewPanel;
    session: GrokBuildUiSession | undefined;
    ready: boolean;
    connecting: boolean;
};

function post(panel: WebviewPanel, message: HostToWebviewMessage): void {
    void panel.webview.postMessage(message);
}

/**
 * Owns Grok chat tabs. Each tab is one session, titled with the chat title.
 */
export class GrokChatHost {
    private readonly chats = new Map<string, OpenChat>();
    private activeLocalId: string | undefined;
    private readonly listeners = new Set<() => void>();

    constructor(
        private readonly context: ExtensionContext,
        private readonly catalog: GrokSessionCatalog,
    ) {}

    onDidChange(listener: () => void): void {
        this.listeners.add(listener);
    }

    snapshots(): OpenChatSnapshot[] {
        return [...this.chats.values()].map((chat) => ({
            localId: chat.localId,
            sessionId: chat.sessionId,
            title: chat.title,
            status: chat.status,
        }));
    }

    openNewChat(): void {
        this.createChat({ title: NEW_CHAT_TITLE, loadSessionId: undefined });
    }

    openOrRevealActiveChat(): void {
        const active =
            this.activeLocalId === undefined ? undefined : this.chats.get(this.activeLocalId);
        if (active !== undefined) {
            active.panel.reveal(ViewColumn.One);
            return;
        }
        const first = this.chats.values().next().value;
        if (first !== undefined) {
            first.panel.reveal(ViewColumn.One);
            return;
        }
        this.openNewChat();
    }

    revealChat(localId: string): void {
        const chat = this.chats.get(localId);
        chat?.panel.reveal(ViewColumn.One);
    }

    openSession(session: ListedGrokSession): void {
        for (const chat of this.chats.values()) {
            if (chat.sessionId === session.sessionId || chat.loadSessionId === session.sessionId) {
                chat.panel.reveal(ViewColumn.One);
                return;
            }
        }
        this.createChat({
            title: chatTitle(session.title),
            loadSessionId: session.sessionId,
        });
    }

    dispose(): void {
        for (const chat of this.chats.values()) {
            chat.session?.dispose();
            chat.panel.dispose();
        }
        this.chats.clear();
    }

    private createChat(options: { title: string; loadSessionId: string | undefined }): void {
        const localId = randomUUID();
        const panel = window.createWebviewPanel(VIEW_TYPE, options.title, ViewColumn.One, {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [this.context.extensionUri],
        });
        panel.iconPath = Uri.joinPath(this.context.extensionUri, "icon.png");
        panel.webview.html = getGrokBuildUiWebviewHtml(this.context.extensionUri, panel.webview);

        const chat: OpenChat = {
            localId,
            sessionId: options.loadSessionId,
            loadSessionId: options.loadSessionId,
            title: options.title,
            status: "starting",
            transcript: [],
            panel,
            session: undefined,
            ready: false,
            connecting: false,
        };
        this.chats.set(localId, chat);
        this.activeLocalId = localId;
        this.emit();

        panel.webview.onDidReceiveMessage((raw: unknown) => {
            const message = parseWebviewToHostMessage(raw);
            if (message === undefined) {
                return;
            }
            if (message.type === "ready") {
                void this.onReady(chat);
                return;
            }
            if (message.type === "send") {
                void this.onSend(chat, message.text);
            }
        });
        panel.onDidChangeViewState((event) => {
            if (event.webviewPanel.active) {
                this.activeLocalId = localId;
            }
        });
        panel.onDidDispose(() => {
            chat.session?.dispose();
            this.chats.delete(localId);
            if (this.activeLocalId === localId) {
                this.activeLocalId = undefined;
            }
            this.emit();
        });
    }

    private async onReady(chat: OpenChat): Promise<void> {
        if (chat.connecting) {
            return;
        }
        if (chat.ready && chat.session !== undefined) {
            post(chat.panel, { type: "transcript", items: chat.transcript });
            post(chat.panel, { type: "status", text: statusText(chat.status) });
            return;
        }
        chat.ready = true;
        chat.connecting = true;
        chat.status = "starting";
        post(chat.panel, { type: "status", text: "Starting Grok…" });
        this.emit();

        const session = new GrokBuildUiSession({
            workspaceRoot: getWorkspaceRootPath(),
            onAgentMarkdown: (text) => {
                chat.transcript = replaceLiveAgent(chat.transcript, text);
                post(chat.panel, { type: "agent", text });
            },
            onTitle: (title) => {
                this.setTitle(chat, chatTitle(title));
            },
            onPermissionWait: (waiting) => {
                chat.status = waiting ? "blocked" : "working";
                post(chat.panel, {
                    type: "status",
                    text: waiting ? "Needs approval" : "Thinking…",
                });
                this.emit();
            },
        });
        chat.session = session;

        try {
            if (chat.loadSessionId !== undefined) {
                chat.transcript = await session.load(chat.loadSessionId);
                chat.sessionId = session.currentSessionId() ?? chat.loadSessionId;
                post(chat.panel, { type: "transcript", items: chat.transcript });
            } else {
                await session.ensureReady();
                chat.sessionId = session.currentSessionId() ?? undefined;
            }
            chat.status = "idle";
            post(chat.panel, { type: "status", text: "Ready" });
            await this.refreshTitle(chat);
        } catch (err: unknown) {
            chat.status = "error";
            post(chat.panel, { type: "error", text: grokErrorDetail(err) });
            post(chat.panel, { type: "status", text: "Disconnected" });
        }
        chat.connecting = false;
        this.emit();
    }

    private async onSend(chat: OpenChat, text: string): Promise<void> {
        const trimmed = text.trim();
        if (trimmed.length === 0) {
            return;
        }
        if (chat.title === NEW_CHAT_TITLE) {
            this.setTitle(chat, chatTitle(undefined, trimmed));
        }
        chat.transcript = appendTranscriptChunk(chat.transcript, { kind: "user", text: trimmed });
        post(chat.panel, { type: "user", text: trimmed });
        chat.status = "working";
        post(chat.panel, { type: "status", text: "Thinking…" });
        this.emit();

        if (chat.session === undefined) {
            await this.onReady(chat);
        }
        const session = chat.session;
        if (session === undefined || session.currentSessionId() === null) {
            post(chat.panel, { type: "error", text: "Grok session is not available." });
            return;
        }
        try {
            await session.sendPrompt(trimmed);
            chat.status = "idle";
            post(chat.panel, { type: "turnComplete" });
            post(chat.panel, { type: "status", text: "Ready" });
            await this.refreshTitle(chat);
        } catch (err: unknown) {
            chat.status = "error";
            post(chat.panel, { type: "error", text: grokErrorDetail(err) });
            post(chat.panel, { type: "status", text: "Error" });
        }
        this.emit();
    }

    private async refreshTitle(chat: OpenChat): Promise<void> {
        const sessionId = chat.sessionId;
        if (sessionId === undefined) {
            return;
        }
        try {
            const sessions = await this.catalog.list();
            const match = sessions.find((session) => session.sessionId === sessionId);
            if (match?.title !== undefined) {
                this.setTitle(chat, chatTitle(match.title));
            }
        } catch {
            // The tab keeps the title it already has when the session list is unavailable.
        }
    }

    private setTitle(chat: OpenChat, title: string): void {
        if (chat.title === title) {
            return;
        }
        chat.title = title;
        chat.panel.title = title;
        this.emit();
    }

    private emit(): void {
        for (const listener of this.listeners) {
            listener();
        }
    }
}

function statusText(status: ChatStatus): string {
    switch (status) {
        case "starting":
            return "Starting Grok…";
        case "working":
            return "Thinking…";
        case "blocked":
            return "Needs approval";
        case "error":
            return "Error";
        case "idle":
            return "Ready";
        default: {
            const exhaustive: never = status;
            return exhaustive;
        }
    }
}

function replaceLiveAgent(
    items: readonly ChatTranscriptItem[],
    text: string,
): ChatTranscriptItem[] {
    const last = items[items.length - 1];
    if (last !== undefined && last.kind === "agent") {
        const next = [...items];
        next[next.length - 1] = { kind: "agent", text };
        return next;
    }
    return [...items, { kind: "agent", text }];
}
