import { describe, expect, it } from "vite-plus/test";
import { matchAgentFromCmdline, matchAgentFromTerminalTitle } from "./knownAgents";

describe("known agent matching", () => {
    it("finds grok in a process command line", () => {
        expect(matchAgentFromCmdline("/home/me/.local/bin/grok --model fast")).toMatchObject({
            id: "grok",
        });
    });

    it("finds grok from terminal tab title", () => {
        expect(matchAgentFromTerminalTitle("dotfiles - grok")).toMatchObject({ id: "grok" });
    });
});
