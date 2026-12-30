import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import {
    ClientSideConnection,
    ndJsonStream,
    PROTOCOL_VERSION,
    RequestError,
    type AuthMethod,
    type AuthMethodAgent,
    type Client,
    type InitializeResponse,
    type NewSessionResponse,
    type PermissionOption,
    type RequestPermissionRequest,
    type RequestPermissionResponse,
    type SessionNotification,
} from "@agentclientprotocol/sdk";
import { window, workspace } from "vscode";

const GROK_COMMAND = "grok";
const GROK_ARGS: string[] = ["agent", "stdio"];

function toUint8ReadableStream(nodeStream: Readable): ReadableStream<Uint8Array> {
    const web = Readable.toWeb(nodeStream);
    if (!(web instanceof ReadableStream)) {
        throw new Error("Failed to convert stdout to a web ReadableStream");
    }
    return web;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object";
}

function isFileNotFoundError(error: unknown): boolean {
    if (!isRecord(error)) {
        return false;
    }
    const code = error.code;
    return code === "ENOENT" || code === "FileNotFound";
}

function isAgentAuthMethod(method: AuthMethod): method is AuthMethodAgent {
    return !("type" in method && method.type === "terminal");
}

/**
 * Picks the authenticate `methodId` for Grok: first agent-type method, else `cached_token`, else
 * `xai.api_key` when `XAI_API_KEY` is set.
 */
export function resolveGrokAuthMethodId(
    methods: readonly AuthMethod[] | undefined,
): string | undefined {
    if (methods === undefined || methods.length === 0) {
        return undefined;
    }
    const cached = methods.find((m) => m.id === "cached_token" && isAgentAuthMethod(m));
    if (cached !== undefined) {
        return cached.id;
    }
    const agentMethod = methods.find(isAgentAuthMethod);
    if (agentMethod !== undefined) {
        return agentMethod.id;
    }
    const apiKey = process.env.XAI_API_KEY;
    if (apiKey !== undefined && apiKey.length > 0) {
        const xaiMethod = methods.find((m) => m.id === "xai.api_key");
        if (xaiMethod !== undefined) {
            return xaiMethod.id;
        }
    }
    return undefined;
}

function isAuthRequiredError(err: unknown): boolean {
    return err instanceof RequestError && err.code === -32000;
}

export function getWorkspaceRootPath(): string {
    const folders = workspace.workspaceFolders;
    if (folders !== undefined && folders.length > 0) {
        return folders[0].uri.fsPath;
    }
    return process.cwd();
}

function resolvePathInWorkspace(filePath: string, workspaceRoot: string): string {
    const root = path.resolve(workspaceRoot);
    const resolved = path.isAbsolute(filePath)
        ? path.resolve(filePath)
        : path.resolve(root, filePath);
    const relative = path.relative(root, resolved);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
        throw new Error(`Path is outside the workspace: ${filePath}`);
    }
    return resolved;
}

async function readWorkspaceTextFile(filePath: string, workspaceRoot: string): Promise<string> {
    const resolved = resolvePathInWorkspace(filePath, workspaceRoot);
    try {
        return await readFile(resolved, "utf-8");
    } catch (err: unknown) {
        if (isFileNotFoundError(err)) {
            return "";
        }
        throw err;
    }
}

async function writeWorkspaceTextFile(
    filePath: string,
    content: string,
    workspaceRoot: string,
): Promise<void> {
    const resolved = resolvePathInWorkspace(filePath, workspaceRoot);
    await mkdir(path.dirname(resolved), { recursive: true });
    await writeFile(resolved, content, "utf-8");
}

function permissionPromptLabel(params: RequestPermissionRequest): string {
    const title = params.toolCall.title;
    if (typeof title === "string" && title.trim().length > 0) {
        return title.trim();
    }
    return "Grok wants to run a tool. Allow it?";
}

function isAllowLikeOption(option: PermissionOption): boolean {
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

export type GrokBuildUiSessionOptions = {
    workspaceRoot: string;
    onAgentMarkdown: (fullText: string) => void;
};

/**
 * One Grok CLI subprocess and chat session for a webview panel.
 */
export class GrokBuildUiSession {
    private child: ChildProcess | null = null;
    private connection: ClientSideConnection | null = null;
    private initResponse: InitializeResponse | null = null;
    private sessionId: string | null = null;
    private agentMarkdown = "";
    private disposed = false;

    constructor(private readonly options: GrokBuildUiSessionOptions) {}

    async ensureReady(): Promise<void> {
        if (this.disposed) {
            throw new Error("Grok session disposed");
        }
        if (this.sessionId !== null) {
            return;
        }
        if (this.connection === null) {
            await this.startProcess();
        }
        const init = this.initResponse;
        if (init === null) {
            throw new Error("Grok agent failed to initialize");
        }
        await this.ensureAuthenticated(init);
        const created = await this.newSessionWithAuthRetry(init);
        this.sessionId = created.sessionId;
    }

    async sendPrompt(text: string): Promise<void> {
        await this.ensureReady();
        if (this.sessionId === null || this.connection === null) {
            throw new Error("Grok session not connected");
        }
        this.agentMarkdown = "";
        const response = await this.connection.prompt({
            sessionId: this.sessionId,
            prompt: [{ type: "text", text }],
        });
        if (response.stopReason === "cancelled") {
            return;
        }
    }

    dispose(): void {
        this.disposed = true;
        if (this.child !== null) {
            this.child.kill();
            this.child = null;
        }
        this.connection = null;
        this.initResponse = null;
        this.sessionId = null;
    }

    private async startProcess(): Promise<void> {
        const cwd = this.options.workspaceRoot;
        this.child = spawn(GROK_COMMAND, [...GROK_ARGS], {
            stdio: ["pipe", "pipe", "pipe"],
            cwd,
            env: process.env,
        });

        this.child.stderr?.on("data", (chunk: Buffer) => {
            console.error(`[Grok Build UI] stderr: ${chunk.toString("utf8")}`);
        });

        const spawnFailure = new Promise<never>((_, reject) => {
            this.child?.once("error", (err) => {
                reject(
                    new Error(`Failed to spawn grok (${err.message}). Is the grok CLI on PATH?`),
                );
            });
        });

        const stdin = this.child.stdin;
        const stdout = this.child.stdout;
        if (stdin === null || stdout === null) {
            throw new Error("Grok agent stdio pipes are missing");
        }
        const stdinWeb = Writable.toWeb(stdin);
        const stdoutWeb = toUint8ReadableStream(stdout);
        const stream = ndJsonStream(stdinWeb, stdoutWeb);
        const workspaceRoot = this.options.workspaceRoot;

        const client: Client = {
            sessionUpdate: async (params) => {
                this.handleSessionUpdate(params);
            },
            requestPermission: requestPermissionFromUser,
            readTextFile: async (params) => {
                const content = await readWorkspaceTextFile(params.path, workspaceRoot);
                return { content };
            },
            writeTextFile: async (params) => {
                await writeWorkspaceTextFile(params.path, params.content, workspaceRoot);
                return {};
            },
        };

        this.connection = new ClientSideConnection((_agent) => client, stream);

        const initPromise = this.connection.initialize({
            protocolVersion: PROTOCOL_VERSION,
            clientCapabilities: {
                fs: { readTextFile: true, writeTextFile: true },
                terminal: false,
            },
            clientInfo: {
                name: "grok-build-ui",
                version: "0.1.0",
                title: "Grok Build UI",
            },
        });

        this.initResponse = await Promise.race([initPromise, spawnFailure]);
        if (this.initResponse.protocolVersion !== PROTOCOL_VERSION) {
            throw new Error(
                `Grok protocol version mismatch: expected ${PROTOCOL_VERSION}, got ${this.initResponse.protocolVersion}`,
            );
        }
    }

    private handleSessionUpdate(params: SessionNotification): void {
        if (this.sessionId !== null && params.sessionId !== this.sessionId) {
            return;
        }
        const update = params.update;
        if (update.sessionUpdate === "agent_message_chunk") {
            const block = update.content;
            if (block.type === "text") {
                this.agentMarkdown += block.text;
                this.options.onAgentMarkdown(this.agentMarkdown);
            }
        }
    }

    private async ensureAuthenticated(init: InitializeResponse): Promise<void> {
        const methodId = resolveGrokAuthMethodId(init.authMethods);
        if (methodId === undefined) {
            return;
        }
        if (this.connection === null) {
            throw new Error("Grok agent not started");
        }
        try {
            await this.connection.authenticate({ methodId });
        } catch (err: unknown) {
            const detail = err instanceof Error ? err.message : String(err);
            throw new Error(`Grok authentication failed (${methodId}): ${detail}`);
        }
    }

    private async newSessionWithAuthRetry(init: InitializeResponse): Promise<NewSessionResponse> {
        if (this.connection === null) {
            throw new Error("Grok agent not started");
        }
        try {
            return await this.connection.newSession({
                cwd: this.options.workspaceRoot,
                mcpServers: [],
            });
        } catch (err: unknown) {
            if (!isAuthRequiredError(err)) {
                throw err;
            }
            await this.ensureAuthenticated(init);
            return await this.connection.newSession({
                cwd: this.options.workspaceRoot,
                mcpServers: [],
            });
        }
    }
}
