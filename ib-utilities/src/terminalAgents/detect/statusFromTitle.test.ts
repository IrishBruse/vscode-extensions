import { describe, expect, it } from "vite-plus/test";
import { knownAgentById } from "./knownAgents";
import { agentStatusFromTitle } from "./statusFromTitle";

describe("agentStatusFromTitle", () => {
    const grok = knownAgentById("grok")!;

    it("detects grok blocked from OSC title", () => {
        expect(agentStatusFromTitle(grok, "⚠ Action Required - dotfiles")).toBe("blocked");
    });

    it("detects grok idle prompt title", () => {
        expect(agentStatusFromTitle(grok, "dotfiles - grok")).toBe("idle");
    });

    it("detects grok working from braille spinner in title", () => {
        expect(agentStatusFromTitle(grok, "⠋ dotfiles - grok")).toBe("working");
    });
});
