import { describe, expect, it } from "vite-plus/test";
import {
    blockSafeParseSpan,
    computeLineStarts,
    lineCountOf,
    parseExpandMaxExtraLines,
} from "./parseWindow";
import { parseScopesRange } from "./scopes";

describe("blockSafeParseSpan", () => {
    it("includes the fence that contains the requested line", () => {
        const source = "before\n```\ncode\n```\n";
        const codeAt = source.indexOf("code");
        const span = blockSafeParseSpan(source, {
            startLine: 3,
            endLine: 3,
            startOffset: codeAt,
            endOffset: codeAt + 4,
            lineCount: 4,
        });
        const slice = source.slice(span.startOffset, span.endOffset);
        expect(slice.startsWith("```")).toBe(true);
        expect(slice).toContain("code");
        expect(slice).not.toContain("before");
        const scopes = parseScopesRange(source, span.startOffset, span.endOffset, 2);
        expect(scopes.some((scope) => scope.kind === "codeBlock")).toBe(true);
    });

    it("includes the table header when the request starts on a body row", () => {
        const source = "intro\n| a | b |\n| --- | --- |\n| 1 | 2 |\n";
        const bodyAt = source.indexOf("| 1 |");
        const span = blockSafeParseSpan(source, {
            startLine: 4,
            endLine: 4,
            startOffset: bodyAt,
            endOffset: bodyAt + 8,
            lineCount: 4,
        });
        const slice = source.slice(span.startOffset, span.endOffset);
        expect(slice.startsWith("| a |")).toBe(true);
        expect(slice).not.toContain("intro");
        const scopes = parseScopesRange(source, span.startOffset, span.endOffset, 2);
        expect(scopes.some((scope) => scope.kind === "table")).toBe(true);
    });

    it("caps an unclosed fence instead of growing to EOF", () => {
        const body = Array.from(
            { length: parseExpandMaxExtraLines + 500 },
            (_, index) => `line ${index}`,
        );
        const source = "```\n" + body.join("\n") + "\nTAIL_MARKER\n";
        const starts = computeLineStarts(source);
        const lineCount = lineCountOf(source, starts);
        const span = blockSafeParseSpan(
            source,
            {
                startLine: 1,
                endLine: 2,
                startOffset: 0,
                endOffset: starts[2] ?? source.length,
                lineCount,
            },
            starts,
        );
        expect(span.endOffset).toBeLessThan(source.length);
        expect(source.slice(span.startOffset, span.endOffset)).not.toContain("TAIL_MARKER");
        const endIndex = starts.findIndex((offset, index) => index > 0 && offset >= span.endOffset);
        const endLine = endIndex === -1 ? starts.length : endIndex;
        expect(endLine).toBeLessThanOrEqual(2 + parseExpandMaxExtraLines);
    });
});
