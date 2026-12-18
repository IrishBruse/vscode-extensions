import { readFileSync, readdirSync } from "fs";
import { homedir } from "os";
import { join } from "path";

const SESSIONS_ROOT = join(homedir(), ".grok", "agent-host", "sessions");
const CACHE_MS = 2500;

type SessionMeta = {
    title?: string;
    workspacePaths?: string[];
    updatedAtMs?: number;
    isArchived?: boolean;
};

const byWorkspace = new Map<string, { at: number; title: string | undefined }>();
const bySessionId = new Map<string, { at: number; title: string | undefined }>();

export function grokChatTitleForSession(sessionId: string | undefined): string | undefined {
    if (!sessionId) {
        return undefined;
    }
    const now = Date.now();
    const cached = bySessionId.get(sessionId);
    if (cached && now - cached.at < CACHE_MS) {
        return cached.title;
    }
    const title = readMetaTitle(join(SESSIONS_ROOT, sessionId, "meta.json"));
    bySessionId.set(sessionId, { at: now, title });
    return title;
}

export function grokChatTitleForWorkspace(workspacePath: string | undefined): string | undefined {
    if (!workspacePath || process.platform !== "linux") {
        return undefined;
    }
    const now = Date.now();
    const cached = byWorkspace.get(workspacePath);
    if (cached && now - cached.at < CACHE_MS) {
        return cached.title;
    }
    const title = findLatestTitleForWorkspace(workspacePath);
    byWorkspace.set(workspacePath, { at: now, title });
    return title;
}

function findLatestTitleForWorkspace(workspacePath: string): string | undefined {
    let best: { title: string; updatedAtMs: number } | undefined;
    let entries: string[];
    try {
        entries = readdirSync(SESSIONS_ROOT, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name);
    } catch {
        return undefined;
    }

    for (const sessionId of entries) {
        const meta = readMeta(join(SESSIONS_ROOT, sessionId, "meta.json"));
        if (!meta?.title || meta.isArchived) {
            continue;
        }
        if (!meta.workspacePaths?.some((path) => path === workspacePath)) {
            continue;
        }
        const updatedAtMs = meta.updatedAtMs ?? 0;
        if (!best || updatedAtMs > best.updatedAtMs) {
            best = { title: meta.title.trim(), updatedAtMs };
        }
    }
    return best?.title;
}

function readMetaTitle(metaPath: string): string | undefined {
    const meta = readMeta(metaPath);
    const title = meta?.title?.trim();
    return title || undefined;
}

function readMeta(metaPath: string): SessionMeta | undefined {
    try {
        return JSON.parse(readFileSync(metaPath, "utf8")) as SessionMeta;
    } catch {
        return undefined;
    }
}
