export type KnownAgent = {
    readonly id: string;
    readonly binaries: readonly string[];
    readonly titleHints: readonly RegExp[];
};

/** Process and title hints ported from Herdr agent manifests (reference/herdr). */
export const KNOWN_AGENTS: readonly KnownAgent[] = [
    {
        id: "grok",
        binaries: ["grok"],
        titleHints: [/grok/i],
    },
    {
        id: "claude",
        binaries: ["claude"],
        titleHints: [/claude/i],
    },
    {
        id: "codex",
        binaries: ["codex"],
        titleHints: [/codex/i],
    },
    {
        id: "cursor",
        binaries: ["cursor-agent", "cursor"],
        titleHints: [/cursor/i],
    },
    {
        id: "opencode",
        binaries: ["opencode"],
        titleHints: [/opencode/i],
    },
    {
        id: "copilot",
        binaries: ["copilot"],
        titleHints: [/copilot/i],
    },
];

export function knownAgentById(id: string): KnownAgent | undefined {
    return KNOWN_AGENTS.find((agent) => agent.id === id);
}

export function matchAgentFromCmdline(cmdline: string): KnownAgent | undefined {
    const lower = cmdline.toLowerCase();
    for (const agent of KNOWN_AGENTS) {
        for (const binary of agent.binaries) {
            if (
                lower.includes(`/${binary}`) ||
                lower.startsWith(`${binary} `) ||
                lower === binary
            ) {
                return agent;
            }
        }
    }
    return undefined;
}

export function matchAgentFromTerminalTitle(title: string): KnownAgent | undefined {
    for (const agent of KNOWN_AGENTS) {
        if (agent.titleHints.some((hint) => hint.test(title))) {
            return agent;
        }
    }
    return undefined;
}
