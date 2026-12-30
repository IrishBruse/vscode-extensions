import {
    EventEmitter,
    ThemeColor,
    ThemeIcon,
    TreeItem,
    TreeItemCollapsibleState,
    type Event,
    type TreeDataProvider,
} from "vscode";
import type { ListedGrokSession } from "../grok/grokSessionCatalog";
import { chatTitle } from "../grok/chatTitle";
import type { ChatStatus, GrokChatHost, OpenChatSnapshot } from "./grokChatHost";
import { formatSessionAge } from "./sessionAge";

export const AGENTS_VIEW_ID = "grok-build-ui.agents";

type AgentRow =
    | { kind: "group"; id: string; label: string; children: AgentRow[] }
    | { kind: "session"; session: ListedGrokSession; status: ChatStatus }
    | { kind: "draft"; chat: OpenChatSnapshot }
    | { kind: "message"; label: string };

class AgentTreeItem extends TreeItem {
    constructor(readonly row: AgentRow) {
        super(labelFor(row), collapsible(row));
        this.id = idFor(row);
        this.contextValue = row.kind;
        if (row.kind === "session") {
            this.description = descriptionFor(row.status, row.session.updatedAt);
            this.tooltip = this.description
                ? `${chatTitle(row.session.title)}\n${this.description}`
                : chatTitle(row.session.title);
            this.iconPath = iconFor(row.status);
            this.command = {
                title: "Open chat",
                command: "grok-build-ui.openAgentChat",
                arguments: [row.session.sessionId],
            };
        }
        if (row.kind === "draft") {
            this.description = descriptionFor(row.chat.status, undefined);
            this.iconPath = iconFor(row.chat.status);
            this.command = {
                title: "Open chat",
                command: "grok-build-ui.openDraftChat",
                arguments: [row.chat.localId],
            };
        }
        if (row.kind === "message") {
            this.iconPath = new ThemeIcon("info");
        }
    }
}

export class AgentsViewProvider implements TreeDataProvider<AgentTreeItem> {
    private readonly changeEvent = new EventEmitter<AgentTreeItem | undefined>();
    private rows: AgentRow[] = [];
    private sessions: ListedGrokSession[] = [];
    private listError: string | undefined;
    private refreshing = false;
    private refreshAgain = false;

    readonly onDidChangeTreeData: Event<AgentTreeItem | undefined> = this.changeEvent.event;

    constructor(
        private readonly host: GrokChatHost,
        private readonly listSessions: () => Promise<ListedGrokSession[]>,
    ) {
        host.onDidChange(() => {
            this.rebuild();
        });
    }

    getTreeItem(element: AgentTreeItem): TreeItem {
        return element;
    }

    getChildren(element?: AgentTreeItem): AgentTreeItem[] {
        if (element === undefined) {
            return this.rows.map((row) => new AgentTreeItem(row));
        }
        if (element.row.kind === "group") {
            return element.row.children.map((row) => new AgentTreeItem(row));
        }
        return [];
    }

    async refresh(): Promise<void> {
        if (this.refreshing) {
            this.refreshAgain = true;
            return;
        }
        this.refreshing = true;
        try {
            this.sessions = await this.listSessions();
            this.listError = undefined;
        } catch (err: unknown) {
            this.listError = err instanceof Error ? err.message : String(err);
        } finally {
            this.refreshing = false;
            this.rebuild();
            if (this.refreshAgain) {
                this.refreshAgain = false;
                void this.refresh();
            }
        }
    }

    sessionById(sessionId: string): ListedGrokSession | undefined {
        return this.sessions.find((session) => session.sessionId === sessionId);
    }

    private rebuild(): void {
        const open = this.host.snapshots();
        const openBySession = new Map<string, OpenChatSnapshot>();
        const drafts: OpenChatSnapshot[] = [];
        for (const chat of open) {
            if (chat.sessionId === undefined) {
                drafts.push(chat);
            } else {
                openBySession.set(chat.sessionId, chat);
            }
        }

        const working: AgentRow[] = [];
        const chats: AgentRow[] = [];
        for (const draft of drafts) {
            working.push({ kind: "draft", chat: draft });
        }
        for (const session of this.sessions) {
            const status = openBySession.get(session.sessionId)?.status ?? "idle";
            const row: AgentRow = { kind: "session", session, status };
            if (status === "working" || status === "blocked" || status === "starting") {
                working.push(row);
            } else {
                chats.push(row);
            }
        }

        const rows: AgentRow[] = [];
        if (this.listError !== undefined) {
            rows.push({ kind: "message", label: this.listError });
        } else if (working.length === 0 && chats.length === 0) {
            rows.push({ kind: "message", label: "No Grok chats in this folder" });
        }
        if (working.length > 0) {
            rows.push({
                kind: "group",
                id: "working",
                label: `Working  ${working.length}`,
                children: working,
            });
        }
        if (chats.length > 0) {
            rows.push({
                kind: "group",
                id: "chats",
                label: `Chats  ${chats.length}`,
                children: chats,
            });
        }
        this.rows = rows;
        this.changeEvent.fire(undefined);
    }
}

function labelFor(row: AgentRow): string {
    switch (row.kind) {
        case "group":
            return row.label;
        case "session":
            return chatTitle(row.session.title);
        case "draft":
            return row.chat.title;
        case "message":
            return row.label;
        default: {
            const exhaustive: never = row;
            return exhaustive;
        }
    }
}

function idFor(row: AgentRow): string {
    switch (row.kind) {
        case "group":
            return `group:${row.id}`;
        case "session":
            return `session:${row.session.sessionId}`;
        case "draft":
            return `draft:${row.chat.localId}`;
        case "message":
            return `message:${row.label}`;
        default: {
            const exhaustive: never = row;
            return exhaustive;
        }
    }
}

function collapsible(row: AgentRow): TreeItemCollapsibleState {
    return row.kind === "group" ? TreeItemCollapsibleState.Expanded : TreeItemCollapsibleState.None;
}

function descriptionFor(status: ChatStatus, updatedAt: string | undefined): string {
    switch (status) {
        case "starting":
            return "Starting";
        case "working":
            return "Thinking";
        case "blocked":
            return "Needs approval";
        case "error":
            return "Error";
        case "idle":
            return formatSessionAge(updatedAt, Date.now());
        default: {
            const exhaustive: never = status;
            return exhaustive;
        }
    }
}

function iconFor(status: ChatStatus): ThemeIcon {
    switch (status) {
        case "blocked":
            return new ThemeIcon("warning", new ThemeColor("notificationsWarningIcon.foreground"));
        case "working":
        case "starting":
            return new ThemeIcon("sync~spin");
        case "error":
            return new ThemeIcon("error");
        case "idle":
            return new ThemeIcon("comment");
        default: {
            const exhaustive: never = status;
            return exhaustive;
        }
    }
}
