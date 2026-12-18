import type { Terminal } from "vscode";

export type AgentStatus = "idle" | "working" | "blocked" | "done" | "unknown";

export type DetectedTerminalAgent = {
    readonly id: string;
    readonly terminal: Terminal;
    readonly status: AgentStatus;
    readonly statusDetail?: string;
    readonly agentKind: string;
    readonly primaryLabel: string;
    readonly secondaryLabel: string;
    readonly focused: boolean;
    readonly cwd?: string;
};

export type TrackedAgent = {
    id: string;
    status: AgentStatus;
    statusDetail?: string;
    primaryLabel: string;
    secondaryLabel: string;
    agentKind?: string;
    focused: boolean;
    idleForMs?: number;
    cwd?: string;
    terminal: Terminal;
};
