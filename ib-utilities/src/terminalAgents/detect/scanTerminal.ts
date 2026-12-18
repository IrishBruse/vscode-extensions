import { basename } from "path";
import type { Terminal } from "vscode";
import { projectPrimaryLabel, projectSecondaryLabel } from "./agentLabels";
import { grokChatTitleForSession, grokChatTitleForWorkspace } from "./grokSessionTitle";
import { mergeGrokChatTitle } from "./grokTitle";
import { findAgentProcessMatch, readLinuxCwd, readLinuxEnvironValue } from "./processTree";
import { matchAgentFromTerminalTitle } from "./knownAgents";
import { agentInsightFromTitle } from "./titleInsight";
import type { AgentStatus, DetectedTerminalAgent } from "../types";

const terminalIds = new WeakMap<Terminal, string>();
let nextTerminalId = 0;

export function terminalAgentId(terminal: Terminal): string {
    let id = terminalIds.get(terminal);
    if (!id) {
        nextTerminalId += 1;
        id = `term-${nextTerminalId}`;
        terminalIds.set(terminal, id);
    }
    return id;
}

export async function scanTerminal(
    terminal: Terminal,
    active: boolean,
): Promise<DetectedTerminalAgent | undefined> {
    const shellPid = await terminal.processId;
    const title = terminal.name?.trim() ?? "";
    const processMatch = shellPid !== undefined ? findAgentProcessMatch(shellPid) : undefined;
    const agent = processMatch?.agent ?? matchAgentFromTerminalTitle(title);
    if (!agent) {
        return undefined;
    }

    const cwd =
        terminal.shellIntegration?.cwd?.fsPath ??
        (shellPid !== undefined ? readLinuxCwd(shellPid) : undefined);
    const workspaceBasename = cwd ? basename(cwd) : undefined;
    let insight = agentInsightFromTitle(agent, title, workspaceBasename);
    if (agent.id === "grok") {
        const sessionId =
            (processMatch?.pid !== undefined
                ? readLinuxEnvironValue(processMatch.pid, "GROK_SESSION_ID")
                : undefined) ??
            (shellPid !== undefined
                ? readLinuxEnvironValue(shellPid, "GROK_SESSION_ID")
                : undefined);
        const chatTitle = grokChatTitleForSession(sessionId) ?? grokChatTitleForWorkspace(cwd);
        insight = mergeGrokChatTitle(insight, chatTitle);
    }
    const labelTitle = insight.cleanTitle || title;
    const status = resolveStatus(insight.status);
    const primaryLabel = projectPrimaryLabel(cwd, labelTitle, agent, insight);
    const secondaryLabel = projectSecondaryLabel(labelTitle, cwd, primaryLabel, agent, insight);

    return {
        id: terminalAgentId(terminal),
        terminal,
        status,
        statusDetail: insight.statusDetail,
        agentKind: agent.id,
        primaryLabel,
        secondaryLabel,
        focused: active,
        cwd,
    };
}

function resolveStatus(fromTitle: AgentStatus): AgentStatus {
    if (fromTitle !== "unknown") {
        return fromTitle;
    }
    return "idle";
}
