import type { AgentStatus } from "./types";

const STATUS_ORDER: AgentStatus[] = ["blocked", "working", "idle", "done", "unknown"];

export function agentStatusSortIndex(status: AgentStatus): number {
    const index = STATUS_ORDER.indexOf(status);
    return index === -1 ? STATUS_ORDER.length : index;
}
