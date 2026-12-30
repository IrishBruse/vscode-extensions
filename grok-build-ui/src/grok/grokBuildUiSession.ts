import type {
    NewSessionResponse,
    RequestPermissionRequest,
    RequestPermissionResponse,
    SessionNotification,
} from "@agentclientprotocol/sdk";
import { window, workspace } from "vscode";
import { appendTranscriptChunk, type ChatTranscriptItem } from "./chatTranscript";
import {
    authenticateGrok,
    connectGrokAgent,
    grokErrorDetail,
    isAuthRequiredError,
    type GrokAgentConnection,
} from "./grokAgentConnection";

function permissionPromptLabel(params: RequestPermissionRequest): string {
    const title = params.toolCall.title;
    if (typeof title === "string" && title.trim().length > 0) {
        return title.trim();
    }
    return "Grok wants to run a tool. Allow it?";
}

function isAllowLikeOption(option: RequestPermissionRequest["options"][number]): boolean {
    if (option.kind === "allow_once" || option.kind === "allow_always") {
        return true;
    }
    const label = option.name.toLowerCase();
    return label.includes("allow") || label.includes("approve") || label.includes("yes");
}

async function requestPermissionFromUser(
    params: RequestPermissionRequest,
): Promise<RequestPermissionResponse> {
    const choice = await window.showInformationMessage(
        permissionPromptLabel(params),
        { modal: true },
        "Allow",
        "Deny",
    );
    if (choice !== "Allow") {
        return { outcome: { outcome: "cancelled" } };
    }
    const allowOption = params.options.find(isAllowLikeOption);
    const fallback = params.options[0];
    const optionId = allowOption?.optionId ?? fallback?.optionId;
    if (optionId === undefined) {
        return { outcome: { outcome: "cancelled" } };
    }
    return { outcome: { outcome: "selected", optionId } };
}

export function getWorkspaceRootPath(): string {
    const folders = workspace.workspaceFolders;
    if (folders !== undefined && folders.length > 0) {
        return folders[0].uri.fsPath;
    }
    return process.cwd();
}

export type GrokBuildUiSessionOptions = {
    workspaceRoot: string;
    onAgentMarkdown: (fullText: string) => void;
    onTitle: (title: string) => void;
    onPermissionWait: (waiting: boolean) => void;
};

/**
 * One Grok CLI subprocess and chat session for a webview panel.
 */
export class GrokBuildUiSession {
    private agent: GrokAgentConnection | null = null;
    private sessionId: string | null = null;
    private agentMarkdown = "";
    private transcript: ChatTranscriptItem[] = [];
    private loadingHistory = false;
    private disposed = false;

    constructor(private readonly options: GrokBuildUiSessionOptions) {}

    currentSessionId(): string | null {
        return this.sessionId;
    }

    async ensureReady(): Promise<void> {
        if (this.disposed) {
            throw new Error("Grok session disposed");
        }
        if (this.sessionId !== null) {
            return;
        }
        const agent = await this.ensureAgent();
        const created = await this.newSessionWithAuthRetry(agent);
        this.sessionId = created.sessionId;
    }

    async load(sessionId: string): Promise<ChatTranscriptItem[]> {
        if (this.disposed) {
            throw new Error("Grok session disposed");
        }
        const agent = await this.ensureAgent();
        this.transcript = [];
        this.loadingHistory = true;
        try {
            await this.loadSessionWithAuthRetry(agent, sessionId);
            this.sessionId = sessionId;
            return this.transcript;
        } catch (err: unknown) {
            throw new Error(grokErrorDetail(err));
        } finally {
            this.loadingHistory = false;
        }
    }

    async sendPrompt(text: string): Promise<void> {
        await this.ensureReady();
        const connection = this.agent?.connection;
        if (this.sessionId === null || connection === undefined) {
            throw new Error("Grok session not connected");
        }
        this.agentMarkdown = "";
        const response = await connection.prompt({
            sessionId: this.sessionId,
            prompt: [{ type: "text", text }],
        });
        if (response.stopReason === "cancelled") {
            return;
        }
    }

    dispose(): void {
        this.disposed = true;
        this.agent?.dispose();
        this.agent = null;
        this.sessionId = null;
    }

    private async ensureAgent(): Promise<GrokAgentConnection> {
        if (this.agent !== null) {
            return this.agent;
        }
        this.agent = await connectGrokAgent(this.options.workspaceRoot, {
            sessionUpdate: (params) => {
                this.handleSessionUpdate(params);
            },
            requestPermission: async (params) => {
                this.options.onPermissionWait(true);
                try {
                    return await requestPermissionFromUser(params);
                } finally {
                    this.options.onPermissionWait(false);
                }
            },
        });
        return this.agent;
    }

    private handleSessionUpdate(params: SessionNotification): void {
        if (
            this.sessionId !== null &&
            params.sessionId !== this.sessionId &&
            !this.loadingHistory
        ) {
            return;
        }
        const update = params.update;
        if (update.sessionUpdate === "session_info_update") {
            const title = update.title?.trim() ?? "";
            if (title.length > 0) {
                this.options.onTitle(title);
            }
            return;
        }
        if (update.sessionUpdate === "user_message_chunk") {
            if (this.loadingHistory && update.content.type === "text") {
                this.transcript = appendTranscriptChunk(this.transcript, {
                    kind: "user",
                    text: update.content.text,
                });
            }
            return;
        }
        if (update.sessionUpdate !== "agent_message_chunk" || update.content.type !== "text") {
            return;
        }
        if (this.loadingHistory) {
            this.transcript = appendTranscriptChunk(this.transcript, {
                kind: "agent",
                text: update.content.text,
            });
            return;
        }
        this.agentMarkdown += update.content.text;
        this.options.onAgentMarkdown(this.agentMarkdown);
    }

    private async newSessionWithAuthRetry(agent: GrokAgentConnection): Promise<NewSessionResponse> {
        try {
            return await agent.connection.newSession({
                cwd: this.options.workspaceRoot,
                mcpServers: [],
            });
        } catch (err: unknown) {
            if (!isAuthRequiredError(err)) {
                throw err;
            }
            await authenticateGrok(agent.connection, agent.init);
            return await agent.connection.newSession({
                cwd: this.options.workspaceRoot,
                mcpServers: [],
            });
        }
    }

    private async loadSessionWithAuthRetry(
        agent: GrokAgentConnection,
        sessionId: string,
    ): Promise<void> {
        const request = {
            sessionId,
            cwd: this.options.workspaceRoot,
            mcpServers: [],
        };
        try {
            await agent.connection.loadSession(request);
        } catch (err: unknown) {
            if (!isAuthRequiredError(err)) {
                throw err;
            }
            await authenticateGrok(agent.connection, agent.init);
            await agent.connection.loadSession(request);
        }
    }
}
