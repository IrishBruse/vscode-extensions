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
    type RequestPermissionRequest,
    type RequestPermissionResponse,
    type SessionNotification,
} from "@agentclientprotocol/sdk";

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

export function isAuthRequiredError(err: unknown): boolean {
    return err instanceof RequestError && err.code === -32000;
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

export type GrokAgentHandlers = {
    sessionUpdate: (params: SessionNotification) => void;
    requestPermission: (params: RequestPermissionRequest) => Promise<RequestPermissionResponse>;
};

export type GrokAgentConnection = {
    connection: ClientSideConnection;
    init: InitializeResponse;
    dispose: () => void;
};

/**
 * Starts `grok agent stdio`, initializes ACP, and authenticates when Grok asks.
 */
export async function connectGrokAgent(
    workspaceRoot: string,
    handlers: GrokAgentHandlers,
): Promise<GrokAgentConnection> {
    const child = spawn(GROK_COMMAND, [...GROK_ARGS], {
        stdio: ["pipe", "pipe", "pipe"],
        cwd: workspaceRoot,
        env: process.env,
    });

    child.stderr?.on("data", (chunk: Buffer) => {
        console.error(`[Grok Build UI] stderr: ${chunk.toString("utf8")}`);
    });

    const spawnFailure = new Promise<never>((_, reject) => {
        child.once("error", (err) => {
            reject(new Error(`Failed to spawn grok (${err.message}). Is the grok CLI on PATH?`));
        });
    });

    const stdin = child.stdin;
    const stdout = child.stdout;
    if (stdin === null || stdout === null) {
        child.kill();
        throw new Error("Grok agent stdio pipes are missing");
    }

    const stream = ndJsonStream(Writable.toWeb(stdin), toUint8ReadableStream(stdout));
    const client: Client = {
        sessionUpdate: async (params) => {
            handlers.sessionUpdate(params);
        },
        requestPermission: handlers.requestPermission,
        readTextFile: async (params) => {
            const content = await readWorkspaceTextFile(params.path, workspaceRoot);
            return { content };
        },
        writeTextFile: async (params) => {
            await writeWorkspaceTextFile(params.path, params.content, workspaceRoot);
            return {};
        },
    };

    const connection = new ClientSideConnection((_agent) => client, stream);
    const initPromise = connection.initialize({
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

    let init: InitializeResponse;
    try {
        init = await Promise.race([initPromise, spawnFailure]);
    } catch (err: unknown) {
        child.kill();
        throw err;
    }
    if (init.protocolVersion !== PROTOCOL_VERSION) {
        child.kill();
        throw new Error(
            `Grok protocol version mismatch: expected ${PROTOCOL_VERSION}, got ${init.protocolVersion}`,
        );
    }

    await authenticateGrok(connection, init);

    return {
        connection,
        init,
        dispose: () => {
            killChild(child);
        },
    };
}

export async function authenticateGrok(
    connection: ClientSideConnection,
    init: InitializeResponse,
): Promise<void> {
    const methodId = resolveGrokAuthMethodId(init.authMethods);
    if (methodId === undefined) {
        return;
    }
    try {
        await connection.authenticate({ methodId });
    } catch (err: unknown) {
        const detail = err instanceof Error ? err.message : String(err);
        throw new Error(`Grok authentication failed (${methodId}): ${detail}`);
    }
}

function killChild(child: ChildProcess): void {
    if (!child.killed) {
        child.kill();
    }
}

/**
 * Reads a short error message from an ACP or process failure.
 */
export function grokErrorDetail(err: unknown): string {
    if (err instanceof RequestError && isRecord(err.data) && typeof err.data.message === "string") {
        return err.data.message;
    }
    if (err instanceof Error) {
        return err.message;
    }
    return String(err);
}
