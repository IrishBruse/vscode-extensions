import { basename } from "path";
import type { KnownAgent } from "./knownAgents";
import type { AgentTitleInsight } from "./titleInsight";

/** Workspace folder basename for stripping; not shown as a tree label. */
export function workspaceFolderLabel(cwd: string | undefined): string {
    if (!cwd) {
        return "";
    }
    const base = basename(cwd);
    if (base && base !== "." && base !== "/") {
        return base;
    }
    return "";
}

/** Drop workspace / agent chrome from Grok-style `context - workspace - grok` titles. */
export function agentTitleContext(
    title: string,
    workspaceLabel: string,
    agent: KnownAgent,
): string {
    let context = title.trim();
    if (!context || /^grok$/i.test(context)) {
        return "";
    }

    context = context.replace(agentTitleSuffixPattern(agent), "").trim();
    context = dropWorkspaceTitleSegments(context, workspaceLabel);

    if (workspaceLabel && context.toLowerCase() === workspaceLabel.toLowerCase()) {
        return "";
    }

    return context;
}

/** Remove segments that repeat the workspace folder name. */
export function dropWorkspaceTitleSegments(title: string, workspaceLabel: string): string {
    if (!title.trim()) {
        return "";
    }
    const wsLower = workspaceLabel.trim().toLowerCase();
    const parts = title
        .split(/\s+-\s+/)
        .map((part) => part.trim())
        .filter(Boolean);
    if (parts.length === 0) {
        return "";
    }
    const kept = wsLower ? parts.filter((part) => part.toLowerCase() !== wsLower) : parts;
    return kept.join(" - ").trim();
}

export function detailRepeatsWorkspace(detail: string, workspaceLabel: string): boolean {
    const normalized = detail.trim().toLowerCase();
    if (!normalized) {
        return true;
    }
    if (workspaceLabel && normalized === workspaceLabel.trim().toLowerCase()) {
        return true;
    }
    return dropWorkspaceTitleSegments(detail, workspaceLabel).length === 0;
}

function agentTitleSuffixPattern(agent: KnownAgent): RegExp {
    const names = [agent.id, "grok", "claude", "codex", "copilot", "opencode", "cursor"]
        .filter((value, index, list) => list.indexOf(value) === index)
        .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`\\s+-\\s+(?:${names.join("|")})$`, "i");
}

type LabelInsight = Pick<AgentTitleInsight, "status" | "statusDetail"> & {
    chatTitleFromOsc?: string;
};

export function projectPrimaryLabel(
    cwd: string | undefined,
    title: string,
    agent: KnownAgent,
    insight?: LabelInsight,
): string {
    const ws = workspaceFolderLabel(cwd);

    const chat =
        insight?.chatTitleFromOsc?.trim() ||
        (insight?.status === "idle" &&
        insight.statusDetail &&
        !detailRepeatsWorkspace(insight.statusDetail, ws)
            ? insight.statusDetail
            : undefined);
    if (chat) {
        return chat;
    }

    const context = agentTitleContext(title, ws, agent);
    if (context && !looksLikeActivityLine(context)) {
        return context;
    }

    if (
        insight?.statusDetail &&
        !detailRepeatsWorkspace(insight.statusDetail, ws) &&
        (insight.status === "working" || insight.status === "blocked")
    ) {
        return insight.statusDetail;
    }

    return agent.id;
}

export function projectSecondaryLabel(
    title: string,
    cwd: string | undefined,
    primaryLabel: string,
    agent: KnownAgent,
    insight?: LabelInsight,
): string {
    const ws = workspaceFolderLabel(cwd);

    if (
        insight?.statusDetail &&
        !detailRepeatsWorkspace(insight.statusDetail, ws) &&
        insight.statusDetail !== primaryLabel &&
        (insight.status === "working" || insight.status === "blocked")
    ) {
        return insight.statusDetail;
    }

    const context = agentTitleContext(title, ws, agent);
    if (context && context !== primaryLabel) {
        return context;
    }

    if (primaryLabel !== agent.id) {
        return agent.id;
    }
    return "";
}

/** Skip spinner-prefixed activity when cwd is missing and title is mid-turn. */
function looksLikeActivityLine(segment: string): boolean {
    return /…|\.\.\.|Waiting|Explore|Read|Search|Run|List|Thinking/i.test(segment);
}
