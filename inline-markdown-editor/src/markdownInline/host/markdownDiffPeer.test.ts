import { beforeEach, describe, expect, it } from "vite-plus/test";
import { TabInputCustom, TabInputText, TabInputTextDiff, Uri, window } from "vscode";
import { hasStandaloneMarkdownTab, markdownDiffPeer, urisFromTabInput } from "./markdownDiffPeer";

const INLINE_MARKDOWN_VIEW_TYPE = "inline-markdown-editor.markdownInline";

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

    it("pairs git and file inline custom editors in the same group", () => {
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const modified = Uri.file("/proj/readme.md");
        mutableWindow.tabGroups.all = [
            {
                tabs: [
                    { input: new TabInputCustom(original, INLINE_MARKDOWN_VIEW_TYPE) },
                    { input: new TabInputCustom(modified, INLINE_MARKDOWN_VIEW_TYPE) },
                ],
            },
        ];

        expect(hasStandaloneMarkdownTab(modified)).toBe(false);
        expect(markdownDiffPeer(modified)).toEqual({ role: "modified", other: original });
        expect(markdownDiffPeer(original)).toEqual({ role: "original", other: modified });
    });

    it("pairs plain-object custom tab inputs like the extension host delivers", () => {
        const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
        const modified = Uri.file("/proj/readme.md");
        mutableWindow.tabGroups.all = [
            {
                tabs: [
                    {
                        input: { viewType: INLINE_MARKDOWN_VIEW_TYPE, uri: original },
                    },
                    {
                        input: { viewType: INLINE_MARKDOWN_VIEW_TYPE, uri: modified },
                    },
                ],
            },
        ];

        expect(hasStandaloneMarkdownTab(modified)).toBe(false);
        expect(markdownDiffPeer(modified)).toEqual({ role: "modified", other: original });
    });

    it("treats a normal markdown tab as standalone", () => {
        const uri = Uri.file("/proj/readme.md");
        mutableWindow.tabGroups.all = [{ tabs: [{ input: new TabInputText(uri) }] }];

        expect(hasStandaloneMarkdownTab(uri)).toBe(true);
        expect(hasStandaloneMarkdownTab(Uri.file("/proj/other.md"))).toBe(true);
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
