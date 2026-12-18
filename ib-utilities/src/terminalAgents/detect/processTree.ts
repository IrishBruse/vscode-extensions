import { readFileSync, readlinkSync } from "fs";
import { matchAgentFromCmdline, type KnownAgent } from "./knownAgents";

const MAX_DEPTH = 12;
const MAX_NODES = 256;

export type AgentProcessMatch = {
    agent: KnownAgent;
    pid: number;
};

export function findAgentProcess(rootPid: number): KnownAgent | undefined {
    return findAgentProcessMatch(rootPid)?.agent;
}

export function findAgentProcessMatch(rootPid: number): AgentProcessMatch | undefined {
    if (process.platform !== "linux" || !Number.isInteger(rootPid) || rootPid <= 1) {
        return undefined;
    }

    const queue: { pid: number; depth: number }[] = [{ pid: rootPid, depth: 0 }];
    let visited = 0;

    while (queue.length > 0 && visited < MAX_NODES) {
        const next = queue.shift();
        if (!next) {
            break;
        }
        visited += 1;
        if (next.depth > MAX_DEPTH) {
            continue;
        }

        const cmdline = readCmdline(next.pid);
        const match = cmdline ? matchAgentFromCmdline(cmdline) : undefined;
        if (match) {
            return { agent: match, pid: next.pid };
        }

        for (const child of readChildren(next.pid)) {
            queue.push({ pid: child, depth: next.depth + 1 });
        }
    }

    return undefined;
}

export function readLinuxEnvironValue(pid: number, key: string): string | undefined {
    if (process.platform !== "linux") {
        return undefined;
    }
    try {
        const raw = readFileSync(`/proc/${pid}/environ`);
        const prefix = `${key}=`;
        for (const entry of raw.toString("utf8").split("\0")) {
            if (entry.startsWith(prefix)) {
                const value = entry.slice(prefix.length).trim();
                return value || undefined;
            }
        }
    } catch {
        return undefined;
    }
    return undefined;
}

function readCmdline(pid: number): string | undefined {
    try {
        return readFileSync(`/proc/${pid}/cmdline`).toString("utf8").replaceAll("\0", " ").trim();
    } catch {
        return undefined;
    }
}

function readChildren(pid: number): number[] {
    try {
        const text = readFileSync(`/proc/${pid}/children`, "utf8").trim();
        if (!text) {
            return [];
        }
        return text
            .split(/\s+/)
            .map((part) => Number.parseInt(part, 10))
            .filter((value) => Number.isInteger(value) && value > 1);
    } catch {
        return [];
    }
}

export function readLinuxCwd(pid: number): string | undefined {
    if (process.platform !== "linux") {
        return undefined;
    }
    try {
        return readlinkSync(`/proc/${pid}/cwd`);
    } catch {
        return undefined;
    }
}
