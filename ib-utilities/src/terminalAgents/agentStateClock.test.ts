import { describe, expect, it } from "vite-plus/test";
import { AgentStateClock } from "./agentStateClock";

describe("AgentStateClock", () => {
    it("resets elapsed time when status changes", () => {
        const clock = new AgentStateClock();
        const agent = { id: "t1", status: "working" };

        const first = clock.touch([agent], 10_000);
        expect(first.get("t1")).toBe(0);

        const second = clock.touch([agent], 25_000);
        expect(second.get("t1")).toBe(15_000);

        const bumped = clock.touch([{ id: "t1", status: "idle" }], 40_000);
        expect(bumped.get("t1")).toBe(0);
    });
});
