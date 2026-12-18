import { Disposable, ExtensionContext, window } from "vscode";
import { AgentStateClock } from "./agentStateClock";
import { scanTerminal, terminalAgentId } from "./detect/scanTerminal";
import type { DetectedTerminalAgent, TrackedAgent } from "./types";

const TITLE_POLL_MS = 350;

export class TerminalAgentRegistry implements Disposable {
    private readonly clock = new AgentStateClock();
    private readonly disposables: Disposable[] = [];
    private readonly latest = new Map<string, TrackedAgent>();
    private readonly lastOscTitle = new Map<string, string>();
    private titlePoll: ReturnType<typeof setInterval> | undefined;
    private onChange: (() => void) | undefined;

    static activate(context: ExtensionContext): TerminalAgentRegistry {
        const registry = new TerminalAgentRegistry();
        registry.disposables.push(
            window.onDidOpenTerminal(() => registry.notify()),
            window.onDidCloseTerminal(() => registry.onTerminalClosed()),
            window.onDidChangeActiveTerminal(() => registry.notify()),
            window.onDidChangeTerminalState(() => registry.notify()),
            window.onDidChangeTerminalShellIntegration(() => registry.notify()),
        );
        context.subscriptions.push(registry);
        return registry;
    }

    setOnChange(listener: () => void): void {
        this.onChange = listener;
    }

    startTitlePolling(): void {
        if (this.titlePoll) {
            return;
        }
        this.titlePoll = setInterval(() => this.pollOscTitles(), TITLE_POLL_MS);
    }

    stopTitlePolling(): void {
        if (!this.titlePoll) {
            return;
        }
        clearInterval(this.titlePoll);
        this.titlePoll = undefined;
    }

    async listAgents(): Promise<TrackedAgent[]> {
        const active = window.activeTerminal;
        const detected: DetectedTerminalAgent[] = [];
        for (const terminal of window.terminals) {
            const agent = await scanTerminal(terminal, terminal === active);
            if (agent) {
                detected.push(agent);
            }
        }

        const idleFor = this.clock.touch(
            detected.map((agent) => ({ id: agent.id, status: agent.status })),
        );

        const tracked = detected.map((agent) => ({
            id: agent.id,
            status: agent.status,
            statusDetail: agent.statusDetail,
            primaryLabel: agent.primaryLabel,
            secondaryLabel: agent.secondaryLabel,
            agentKind: agent.agentKind,
            focused: agent.focused,
            idleForMs: idleFor.get(agent.id),
            cwd: agent.cwd,
            terminal: agent.terminal,
        }));
        this.latest.clear();
        for (const agent of tracked) {
            this.latest.set(agent.id, agent);
        }
        return tracked;
    }

    focusById(agentId: string | undefined): void {
        if (!agentId) {
            return;
        }
        this.latest.get(agentId)?.terminal.show();
    }

    dispose(): void {
        this.stopTitlePolling();
        for (const disposable of this.disposables) {
            disposable.dispose();
        }
        this.disposables.length = 0;
    }

    private notify(): void {
        this.onChange?.();
    }

    private onTerminalClosed(): void {
        this.lastOscTitle.clear();
        this.notify();
    }

    private pollOscTitles(): void {
        let changed = false;
        const seen = new Set<string>();
        for (const terminal of window.terminals) {
            const id = terminalAgentId(terminal);
            seen.add(id);
            const prev = this.lastOscTitle.get(id);
            const next = terminal.name;
            if (prev !== next) {
                this.lastOscTitle.set(id, next);
                changed = true;
            }
        }
        for (const id of this.lastOscTitle.keys()) {
            if (!seen.has(id)) {
                this.lastOscTitle.delete(id);
                changed = true;
            }
        }
        if (changed) {
            this.notify();
        }
    }
}
