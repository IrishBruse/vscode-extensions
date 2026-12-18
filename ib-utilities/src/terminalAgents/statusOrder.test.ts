import { describe, expect, it } from "vite-plus/test";
import { agentStatusSortIndex } from "./statusOrder";

describe("agentStatusSortIndex", () => {
    it("orders blocked before working and idle", () => {
        expect(agentStatusSortIndex("blocked")).toBeLessThan(agentStatusSortIndex("working"));
        expect(agentStatusSortIndex("working")).toBeLessThan(agentStatusSortIndex("idle"));
    });
});
