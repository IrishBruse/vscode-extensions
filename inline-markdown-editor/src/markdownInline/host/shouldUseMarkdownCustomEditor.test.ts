import { describe, expect, it } from "vite-plus/test";
import { Uri } from "vscode";
import {
    isDirectMarkdownEditUri,
    shouldUseMarkdownCustomEditor,
} from "./shouldUseMarkdownCustomEditor";

describe("shouldUseMarkdownCustomEditor", () => {
    describe("isDirectMarkdownEditUri", () => {
        it("allows workspace and untitled documents", () => {
            expect(isDirectMarkdownEditUri(Uri.file("/proj/readme.md"))).toBe(true);
            expect(
                isDirectMarkdownEditUri(Uri.from({ scheme: "untitled", path: "/Untitled-1" })),
            ).toBe(true);
            expect(
                isDirectMarkdownEditUri(Uri.from({ scheme: "vscode-remote", path: "/home/a.md" })),
            ).toBe(true);
        });

        it("treats git and history documents as read-only", () => {
            expect(
                isDirectMarkdownEditUri(Uri.from({ scheme: "git", path: "/proj/readme.md" })),
            ).toBe(false);
            expect(
                isDirectMarkdownEditUri(Uri.from({ scheme: "gitlens", path: "/proj/readme.md" })),
            ).toBe(false);
            expect(
                isDirectMarkdownEditUri(
                    Uri.from({ scheme: "vscode-local-history", path: "/proj/readme.md" }),
                ),
            ).toBe(false);
        });
    });

    it("keeps the inline editor for every markdown resource", () => {
        expect(shouldUseMarkdownCustomEditor(Uri.file("/proj/readme.md"))).toBe(true);
        expect(
            shouldUseMarkdownCustomEditor(Uri.from({ scheme: "git", path: "/proj/readme.md" })),
        ).toBe(true);
        expect(
            shouldUseMarkdownCustomEditor(
                Uri.from({ scheme: "vscode-local-history", path: "/proj/README.MD" }),
            ),
        ).toBe(true);
        expect(shouldUseMarkdownCustomEditor(Uri.file("/proj/readme.txt"))).toBe(false);
    });
});
