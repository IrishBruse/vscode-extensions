import { describe, expect, it } from "vite-plus/test";
import {
    formatWorkingDetail,
    insightFromGrokTitle,
    mergeGrokChatTitle,
    splitGrokTitleBody,
    stripBrailleSpinner,
    stripLeadingActivityGlyph,
} from "./grokTitle";

describe("stripBrailleSpinner", () => {
    it("removes braille cells", () => {
        expect(stripBrailleSpinner("⠋ dotfiles - grok")).toBe("dotfiles - grok");
    });
});

describe("insightFromGrokTitle", () => {
    it("marks blocked with approval detail from OSC title", () => {
        const insight = insightFromGrokTitle("⚠ Action Required - dotfiles");
        expect(insight.status).toBe("blocked");
        expect(insight.statusDetail).toBe("dotfiles");
        expect(insight.cleanTitle).toBe("dotfiles");
    });

    it("marks idle without spinner chrome", () => {
        const insight = insightFromGrokTitle("dotfiles - grok");
        expect(insight.status).toBe("idle");
        expect(insight.cleanTitle).toBe("dotfiles");
    });

    it("extracts working activity and clean title", () => {
        const insight = insightFromGrokTitle(
            "⠋ Waiting on subagent… 2.8s - vscode-extensions - grok",
            "vscode-extensions",
        );
        expect(insight.status).toBe("working");
        expect(insight.statusDetail).toBe("Waiting on subagent… 2.8s");
        expect(insight.cleanTitle).not.toMatch(/[\u2800-\u28FF]/);
    });

    it("keeps Thinking and chat summary when both appear in the OSC title", () => {
        const insight = insightFromGrokTitle(
            "⠋ Thinking - Self-contained Agents panel - vscode-extensions - grok",
            "vscode-extensions",
        );
        expect(insight.statusDetail).toBe("Thinking - Self-contained Agents panel");
    });

    it("fills chat summary when OSC only says Thinking", () => {
        const insight = mergeGrokChatTitle(
            insightFromGrokTitle("⠋ Thinking - vscode-extensions - grok", "vscode-extensions"),
            "Self-contained Agents panel",
        );
        expect(insight.statusDetail).toBe("Thinking - Self-contained Agents panel");
    });

    it("parses Thinking lines without a trailing grok suffix", () => {
        expect(
            splitGrokTitleBody(stripLeadingActivityGlyph("⠋ Thinking - My chat summary")).activity,
        ).toBe("Thinking - My chat summary");
        expect(formatWorkingDetail("Thinking", "My chat summary")).toBe(
            "Thinking - My chat summary",
        );
    });

    it("detects plan approval phrasing in blocked titles", () => {
        const insight = insightFromGrokTitle("⚠ Action Required - Approve plan");
        expect(insight.status).toBe("blocked");
        expect(insight.statusDetail).toBe("Approve plan");
    });
});
