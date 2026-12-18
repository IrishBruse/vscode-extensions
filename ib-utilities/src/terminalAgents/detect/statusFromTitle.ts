import type { AgentStatus } from "../types";
import type { KnownAgent } from "./knownAgents";
import { agentInsightFromTitle } from "./titleInsight";

/**
 * Title/OSC heuristics from Herdr grok.toml and claude.toml (no terminal scrollback required).
 */
export function agentStatusFromTitle(agent: KnownAgent, title: string): AgentStatus {
    return agentInsightFromTitle(agent, title).status;
}
