import { beforeEach, describe, expect, it } from "vite-plus/test";
import { TabInputText, TabInputTextDiff, Uri, window } from "vscode";
import { hasStandaloneMarkdownTab, markdownDiffPeer, urisFromTabInput } from "./markdownDiffPeer";

const mutableWindow = window as unknown as {
    tabGroups: { all: { tabs: { input: unknown }[] }[] };
};

describe("markdownDiffPeer", () => {
    beforeEach(() => {
        mutableWindow.tabGroups.all = [];
    });

    it("finds the original side of a text diff", () => {
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const modified = Uri.file("/proj/readme.md");
        mutableWindow.tabGroups.all = [{ tabs: [{ input: { original, modified } }] }];

        expect(markdownDiffPeer(modified)).toEqual({ role: "modified", other: original });
        expect(markdownDiffPeer(original)).toEqual({ role: "original", other: modified });
    });

    it("finds a file inside a multi-diff tab", () => {
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const modified = Uri.file("/proj/readme.md");
        mutableWindow.tabGroups.all = [
            { tabs: [{ input: { textDiffs: [{ original, modified }] } }] },
        ];

        expect(markdownDiffPeer(modified)?.role).toBe("modified");
    });

    it("finds the result of a merge", () => {
        const base = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const result = Uri.file("/proj/readme.md");
        mutableWindow.tabGroups.all = [{ tabs: [{ input: { base, result } }] }];

        expect(markdownDiffPeer(result)).toEqual({ role: "modified", other: base });
    });

    it("treats a normal markdown tab as standalone", () => {
        const uri = Uri.file("/proj/readme.md");
        mutableWindow.tabGroups.all = [{ tabs: [{ input: new TabInputText(uri) }] }];

        expect(hasStandaloneMarkdownTab(uri)).toBe(true);
        expect(hasStandaloneMarkdownTab(Uri.file("/proj/other.md"))).toBe(false);
    });

    it("lists uris from text diffs and multi-diff tabs", () => {
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const modified = Uri.file("/proj/readme.md");
        expect(urisFromTabInput(new TabInputTextDiff(original, modified))).toEqual([
            original,
            modified,
        ]);
        expect(urisFromTabInput({ textDiffs: [{ original, modified }] })).toEqual([
            original,
            modified,
        ]);
    });
});
