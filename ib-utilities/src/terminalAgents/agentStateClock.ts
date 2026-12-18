type ClockEntry = {
    status: string;
    changedAt: number;
};

/** Tracks how long each agent has been in its current status. */
export class AgentStateClock {
    private readonly byId = new Map<string, ClockEntry>();

    touch(
        agents: readonly { id: string; status: string }[],
        now = Date.now(),
    ): Map<string, number> {
        const idleFor = new Map<string, number>();
        const seen = new Set<string>();

        for (const agent of agents) {
            const key = agent.id;
            seen.add(key);
            const status = agent.status;
            let entry = this.byId.get(key);
            if (!entry || entry.status !== status) {
                entry = { status, changedAt: now };
                this.byId.set(key, entry);
            }
            idleFor.set(key, now - entry.changedAt);
        }

        for (const key of this.byId.keys()) {
            if (!seen.has(key)) {
                this.byId.delete(key);
            }
        }

        return idleFor;
    }
}
