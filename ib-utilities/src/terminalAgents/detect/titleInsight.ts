import type { AgentStatus } from "../types";
import type { KnownAgent } from "./knownAgents";
import { insightFromGrokTitle } from "./grokTitle";

export type AgentTitleInsight = {
    status: AgentStatus;
    statusDetail?: string;
    cleanTitle: string;
};

const BRAILLE_SPINNER = /[\u2800-\u28FF]/;
const CLAUDE_BUSY_TITLE = /^[\u2800-\u28FF\u25D0-\u25D3] /;

export function agentInsightFromTitle(
    agent: KnownAgent,
    title: string,
    workspaceBasename?: string,
): AgentTitleInsight {
    const trimmed = title.trim();
    if (!trimmed) {
        return { status: "unknown", cleanTitle: "" };
    }

    switch (agent.id) {
        case "grok":
            return insightFromGrokTitle(trimmed, workspaceBasename);
        case "claude":
            return insightFromClaudeTitle(trimmed);
        default:
            return insightFromGenericTitle(trimmed);
    }
}

function insightFromClaudeTitle(title: string): AgentTitleInsight {
    const cleanTitle = title
        .replace(/[\u2800-\u28FF\u25D0-\u25D3]/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();
    if (CLAUDE_BUSY_TITLE.test(title) || BRAILLE_SPINNER.test(title)) {
        return { status: "working", cleanTitle };
    }
    if (/action required|permission/i.test(title)) {
        return { status: "blocked", statusDetail: "Needs approval", cleanTitle };
    }
    if (/claude code/i.test(cleanTitle) || /^claude$/i.test(cleanTitle)) {
        return { status: "idle", cleanTitle };
    }
    return { status: "unknown", cleanTitle };
}

function insightFromGenericTitle(title: string): AgentTitleInsight {
    const cleanTitle = title.replace(BRAILLE_SPINNER, "").trim();
    if (BRAILLE_SPINNER.test(title) || CLAUDE_BUSY_TITLE.test(title)) {
        return { status: "working", cleanTitle };
    }
    if (/action required|permission|waiting for input/i.test(title)) {
        return { status: "blocked", statusDetail: "Needs approval", cleanTitle };
    }
    return { status: "unknown", cleanTitle };
}
