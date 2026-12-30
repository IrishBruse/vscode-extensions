import type { ClientSideConnection, SessionInfo } from "@agentclientprotocol/sdk";
import { connectGrokAgent, grokErrorDetail, type GrokAgentConnection } from "./grokAgentConnection";

export type ListedGrokSession = {
    sessionId: string;
    title: string | undefined;
    updatedAt: string | undefined;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object";
}

export function sessionKind(meta: SessionInfo["_meta"]): string | undefined {
    if (meta === null || meta === undefined) {
        return undefined;
    }
    const session = meta["x.ai/session"];
    if (!isRecord(session) || typeof session.kind !== "string") {
        return undefined;
    }
    return session.kind;
}

function toListedSession(info: SessionInfo): ListedGrokSession | undefined {
    if (sessionKind(info._meta) === "subagent") {
        return undefined;
    }
    const title = info.title?.trim();
    return {
        sessionId: info.sessionId,
        title: title !== undefined && title.length > 0 ? title : undefined,
        updatedAt: info.updatedAt ?? undefined,
    };
}

async function listAllSessions(
    connection: ClientSideConnection,
    cwd: string,
): Promise<ListedGrokSession[]> {
    const listed: ListedGrokSession[] = [];
    let cursor: string | undefined;
    for (;;) {
        const page = await connection.listSessions(
            cursor === undefined ? { cwd } : { cwd, cursor },
        );
        for (const info of page.sessions) {
            const session = toListedSession(info);
            if (session !== undefined) {
                listed.push(session);
            }
        }
        const next = page.nextCursor;
        if (next === undefined || next === null || next.length === 0) {
            return listed;
        }
        cursor = next;
    }
}

/**
 * Keeps one Grok ACP process for `session/list` in the current workspace.
 */
export class GrokSessionCatalog {
    private agent: GrokAgentConnection | undefined;
    private starting: Promise<GrokAgentConnection> | undefined;
    private listing: Promise<ListedGrokSession[]> | undefined;

    constructor(private readonly workspaceRoot: string) {}

    async list(): Promise<ListedGrokSession[]> {
        if (this.listing !== undefined) {
            return this.listing;
        }
        this.listing = this.listNow();
        try {
            return await this.listing;
        } finally {
            this.listing = undefined;
        }
    }

    private async listNow(): Promise<ListedGrokSession[]> {
        const agent = await this.ensureAgent();
        try {
            return await listAllSessions(agent.connection, this.workspaceRoot);
        } catch (err: unknown) {
            this.dispose();
            throw new Error(grokErrorDetail(err));
        }
    }

    dispose(): void {
        this.starting = undefined;
        this.agent?.dispose();
        this.agent = undefined;
    }

    private async ensureAgent(): Promise<GrokAgentConnection> {
        if (this.agent !== undefined) {
            return this.agent;
        }
        if (this.starting !== undefined) {
            return this.starting;
        }
        this.starting = connectGrokAgent(this.workspaceRoot, {
            sessionUpdate: () => {},
            requestPermission: async () => ({ outcome: { outcome: "cancelled" } }),
        }).then((agent) => {
            this.agent = agent;
            this.starting = undefined;
            return agent;
        });
        try {
            return await this.starting;
        } catch (err: unknown) {
            this.starting = undefined;
            throw err;
        }
    }
}
