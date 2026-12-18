import { basename } from "path";
import type { KnownAgent } from "./knownAgents";
import type { AgentTitleInsight } from "./titleInsight";

/** Drop workspace / agent chrome from Grok-style `context - workspace - grok` titles. */
export function agentTitleContext(title: string, primaryLabel: string, agent: KnownAgent): string {
    let context = title.trim();
    if (!context || /^grok$/i.test(context)) {
        return "";
    }

    context = context.replace(agentTitleSuffixPattern(agent), "").trim();
    context = dropWorkspaceTitleSegments(context, primaryLabel);

    if (primaryLabel && context.toLowerCase() === primaryLabel.toLowerCase()) {
        return "";
    }

    return context;
}

/** Remove segments that repeat the workspace folder already shown as the primary label. */
export function dropWorkspaceTitleSegments(title: string, primaryLabel: string): string {
    if (!title.trim()) {
        return "";
    }
    const primaryLower = primaryLabel.trim().toLowerCase();
    const parts = title
        .split(/\s+-\s+/)
        .map((part) => part.trim())
        .filter(Boolean);
    if (parts.length === 0) {
        return "";
    }
    const kept = parts.filter((part) => part.toLowerCase() !== primaryLower);
    return kept.join(" - ").trim();
}

export function detailRepeatsWorkspace(detail: string, primaryLabel: string): boolean {
    const normalized = detail.trim().toLowerCase();
    if (!normalized) {
        return true;
    }
    if (normalized === primaryLabel.trim().toLowerCase()) {
        return true;
    }
    return dropWorkspaceTitleSegments(detail, primaryLabel).length === 0;
}

function agentTitleSuffixPattern(agent: KnownAgent): RegExp {
    const names = [agent.id, "grok", "claude", "codex", "copilot", "opencode", "cursor"]
        .filter((value, index, list) => list.indexOf(value) === index)
        .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`\\s+-\\s+(?:${names.join("|")})$`, "i");
}

export function projectPrimaryLabel(
    cwd: string | undefined,
    title: string,
    agent: KnownAgent,
): string {
    if (cwd) {
        const base = basename(cwd);
        if (base && base !== "." && base !== "/") {
            return base;
        }
    }
    const session = title.split(/\s+-\s+/)[0]?.trim();
    if (
        session &&
        session.length > 0 &&
        !/^grok$/i.test(session) &&
        !looksLikeActivityLine(session)
    ) {
        return session;
    }
    return agent.id;
}

export function projectSecondaryLabel(
    title: string,
    cwd: string | undefined,
    primaryLabel: string,
    agent: KnownAgent,
    insight?: Pick<AgentTitleInsight, "status" | "statusDetail">,
): string {
    if (insight?.statusDetail && !detailRepeatsWorkspace(insight.statusDetail, primaryLabel)) {
        return insight.statusDetail;
    }
    const context = agentTitleContext(title, primaryLabel, agent);
    if (context) {
        return context;
    }
    if (cwd) {
        const base = basename(cwd);
        if (base && base !== primaryLabel) {
            return base;
        }
    }
    return agent.id;
}

/** Skip spinner-prefixed activity when cwd is missing and title is mid-turn. */
function looksLikeActivityLine(segment: string): boolean {
    return /…|\.\.\.|Waiting|Explore|Read|Search|Run|List|Thinking/i.test(segment);
}
