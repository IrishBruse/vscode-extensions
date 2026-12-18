import { describe, expect, it } from "vite-plus/test";
import { knownAgentById } from "./knownAgents";
import {
    agentTitleContext,
    dropWorkspaceTitleSegments,
    projectPrimaryLabel,
    projectSecondaryLabel,
} from "./agentLabels";
import { insightFromGrokTitle } from "./grokTitle";

describe("agentTitleContext", () => {
    const grok = knownAgentById("grok")!;

    it("strips the workspace prefix when the tab title repeats it", () => {
        expect(agentTitleContext("vscode-extensions - grok", "vscode-extensions", grok)).toBe("");
        expect(agentTitleContext("dotfiles - grok", "dotfiles", grok)).toBe("");
    });

    it("keeps file or task context after the workspace name", () => {
        expect(agentTitleContext("dotfiles - .gitmodules", "dotfiles", grok)).toBe(".gitmodules");
    });

    it("drops a middle workspace segment in grok session titles", () => {
        const title = "Self-contained Agents panel - vscode-extensions - grok";
        expect(agentTitleContext(title, "vscode-extensions", grok)).toBe(
            "Self-contained Agents panel",
        );
        expect(dropWorkspaceTitleSegments("foo - vscode-extensions", "vscode-extensions")).toBe(
            "foo",
        );
    });
});

describe("projectSecondaryLabel", () => {
    const grok = knownAgentById("grok")!;

    it("does not repeat vscode-extensions in the subtitle", () => {
        const primary = projectPrimaryLabel(
            "/home/e/git/vscode-extensions",
            "vscode-extensions - grok",
            grok,
        );
        expect(primary).toBe("vscode-extensions");
        expect(
            projectSecondaryLabel(
                "vscode-extensions - grok",
                "/home/e/git/vscode-extensions",
                primary,
                grok,
            ),
        ).toBe("grok");
    });

    it("uses session context instead of repeating vscode-extensions while working", () => {
        const cwd = "/home/econn/git/vscode-extensions";
        const title = "⠋ Waiting on subagent… - vscode-extensions - grok";
        const insight = insightFromGrokTitle(title, "vscode-extensions");
        const primary = projectPrimaryLabel(cwd, insight.cleanTitle, grok);
        expect(projectSecondaryLabel(insight.cleanTitle, cwd, primary, grok, insight)).toBe(
            "Waiting on subagent…",
        );
    });
});
