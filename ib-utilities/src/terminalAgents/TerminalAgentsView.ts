import {
    Event,
    EventEmitter,
    ExtensionContext,
    ThemeColor,
    ThemeIcon,
    TreeDataProvider,
    TreeItem,
    TreeItemCollapsibleState,
    window,
} from "vscode";
import { Commands, Views } from "../constants";
import { registerCommandIB } from "../lib/vscode/vscode";
import { formatIdleDuration } from "./formatDuration";
import { agentStatusSortIndex } from "./statusOrder";
import { TerminalAgentRegistry } from "./terminalAgentRegistry";
import { spawnGrokEditorTerminal } from "./spawnGrokEditorTerminal";
import type { AgentStatus, TrackedAgent } from "./types";

const POLL_MS = 450;

const GROUP_LABEL: Record<AgentStatus, string> = {
    blocked: "Blocked",
    working: "Working",
    idle: "Idle",
    done: "Done",
    unknown: "Unknown",
};

class StatusGroupItem extends TreeItem {
    constructor(
        readonly status: AgentStatus,
        readonly agents: TrackedAgent[],
    ) {
        super(`${GROUP_LABEL[status]}  ${agents.length}`, TreeItemCollapsibleState.Expanded);
        this.id = `group:${status}`;
        this.contextValue = "agentStatusGroup";
    }
}

class AgentItem extends TreeItem {
    constructor(readonly agent: TrackedAgent) {
        const suffix =
            agent.status === "idle" && agent.idleForMs !== undefined
                ? formatIdleDuration(agent.idleForMs)
                : "";
        super(agent.primaryLabel, TreeItemCollapsibleState.None);
        this.id = `agent:${agent.id}`;
        this.description = [agent.secondaryLabel, suffix].filter(Boolean).join("  ");
        this.tooltip = buildTooltip(agent);
        this.contextValue = "terminalAgent";
        this.iconPath = iconForStatus(agent.status, agent.focused);
        this.command = {
            title: "Focus terminal",
            command: Commands.FocusTerminalAgent,
            arguments: [agent.id],
        };
    }
}

class MessageItem extends TreeItem {
    constructor(label: string, icon?: string) {
        super(label, TreeItemCollapsibleState.None);
        this.contextValue = "info";
        if (icon) {
            this.iconPath = new ThemeIcon(icon);
        }
    }
}

function iconForStatus(status: AgentStatus, focused: boolean): ThemeIcon {
    switch (status) {
        case "blocked":
            return new ThemeIcon("warning", new ThemeColor("notificationsWarningIcon.foreground"));
        case "working":
            return new ThemeIcon("sync~spin");
        case "done":
            return new ThemeIcon("check");
        case "unknown":
            return new ThemeIcon("question");
        default:
            return new ThemeIcon(focused ? "circle-filled" : "circle-outline");
    }
}

function buildTooltip(agent: TrackedAgent): string {
    const lines = [
        agent.primaryLabel,
        agent.secondaryLabel,
        agent.statusDetail && agent.statusDetail !== agent.secondaryLabel
            ? agent.statusDetail
            : undefined,
        `Status: ${agent.status}`,
        `Terminal: ${agent.id}`,
    ];
    if (agent.agentKind) {
        lines.push(`Agent: ${agent.agentKind}`);
    }
    if (agent.cwd) {
        lines.push(`Folder: ${agent.cwd}`);
    }
    if (agent.idleForMs !== undefined) {
        lines.push(`In this state: ${formatIdleDuration(agent.idleForMs)}`);
    }
    return lines.filter(Boolean).join("\n");
}

export class TerminalAgentsViewProvider implements TreeDataProvider<TreeItem> {
    private changeEvent = new EventEmitter<TreeItem | undefined>();
    private timer: ReturnType<typeof setInterval> | undefined;
    private generation = 0;
    private groups: StatusGroupItem[] = [];
    private hint: string | undefined;
    private signature = "";
    private readonly registry: TerminalAgentRegistry;

    get onDidChangeTreeData(): Event<TreeItem | undefined> {
        return this.changeEvent.event;
    }

    static activate(context: ExtensionContext): void {
        const registry = TerminalAgentRegistry.activate(context);
        const provider = new TerminalAgentsViewProvider(registry);
        registry.setOnChange(() => {
            void provider.refresh();
        });

        const treeView = window.createTreeView(Views.TerminalAgents, {
            treeDataProvider: provider,
            showCollapseAll: true,
        });
        context.subscriptions.push(treeView);
        context.subscriptions.push(
            treeView.onDidChangeVisibility((event) => {
                if (event.visible) {
                    provider.startPolling();
                    registry.startTitlePolling();
                } else {
                    provider.stopPolling();
                    registry.stopTitlePolling();
                }
            }),
        );
        if (treeView.visible) {
            provider.startPolling();
            registry.startTitlePolling();
        }

        registerCommandIB(Commands.RefreshTerminalAgents, () => provider.refresh(), context);
        registerCommandIB(
            Commands.SpawnGrokTerminal,
            () => spawnGrokEditorTerminal(context),
            context,
        );
        registerCommandIB(
            Commands.FocusTerminalAgent,
            (agentId?: string) => registry.focusById(agentId),
            context,
        );
        context.subscriptions.push({
            dispose: () => {
                provider.stopPolling();
                registry.stopTitlePolling();
            },
        });
    }

    constructor(registry: TerminalAgentRegistry) {
        this.registry = registry;
    }

    getTreeItem(element: TreeItem): TreeItem {
        return element;
    }

    getChildren(element?: TreeItem): TreeItem[] {
        if (element instanceof StatusGroupItem) {
            return element.agents.map((agent) => new AgentItem(agent));
        }
        if (this.groups.length === 0) {
            const empty = this.hint ?? "No coding agents in integrated terminals";
            return [new MessageItem(empty)];
        }
        return this.groups;
    }

    startPolling(): void {
        void this.refresh();
        if (this.timer) {
            return;
        }
        this.timer = setInterval(() => {
            void this.refresh();
        }, POLL_MS);
    }

    stopPolling(): void {
        if (!this.timer) {
            return;
        }
        clearInterval(this.timer);
        this.timer = undefined;
    }

    async refresh(): Promise<void> {
        const generation = ++this.generation;
        const tracked = await this.registry.listAgents();
        if (generation !== this.generation) {
            return;
        }

        this.hint =
            tracked.length === 0
                ? "Run grok, Claude Code, Codex, or another agent CLI in a VS Code terminal"
                : undefined;

        const byStatus = new Map<AgentStatus, TrackedAgent[]>();
        for (const agent of tracked) {
            const bucket = byStatus.get(agent.status) ?? [];
            bucket.push(agent);
            byStatus.set(agent.status, bucket);
        }

        for (const bucket of byStatus.values()) {
            bucket.sort((a, b) => a.primaryLabel.localeCompare(b.primaryLabel));
        }

        this.groups = [...byStatus.entries()]
            .sort(([a], [b]) => agentStatusSortIndex(a) - agentStatusSortIndex(b))
            .map(([status, agents]) => new StatusGroupItem(status, agents));

        this.publish();
    }

    private publish(): void {
        const signature = this.groups
            .map(
                (group) =>
                    `${group.status}:${group.agents
                        .map(
                            (a) =>
                                `${a.id}:${a.status}:${a.primaryLabel}:${a.secondaryLabel}:${a.statusDetail ?? ""}:${a.idleForMs ?? ""}:${a.focused ? 1 : 0}`,
                        )
                        .join(",")}`,
            )
            .join("|");
        if (signature === this.signature) {
            return;
        }
        this.signature = signature;
        this.changeEvent.fire(undefined);
    }
}
