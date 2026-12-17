import { describe, expect, it } from "vite-plus/test";
import { documentReplaceKind } from "./documentReplace";

describe("documentReplaceKind", () => {
    it("appends when the next text grows a non-empty prefix", () => {
        expect(documentReplaceKind("abc", "abcdef")).toEqual({
            kind: "append",
            suffix: "def",
        });
    });

    it("replaces when the next text is not a longer prefix match", () => {
        expect(documentReplaceKind("abc", "abx")).toEqual({ kind: "replace" });
        expect(documentReplaceKind("abc", "abc")).toEqual({ kind: "replace" });
        expect(documentReplaceKind("", "abc")).toEqual({ kind: "replace" });
        expect(documentReplaceKind("abcdef", "abc")).toEqual({ kind: "replace" });
    });
});
