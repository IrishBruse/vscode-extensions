import { describe, expect, it } from "vite-plus/test";
import { describeDiffPaint, diffPaintSummary } from "./debug";

describe("diff debug helpers", () => {
    it("summarizes paint for logs", () => {
        expect(diffPaintSummary(undefined)).toEqual({ paint: null });
        expect(
            diffPaintSummary({ kind: "added", lines: [1], inner: [], removedBlocks: [] }),
        ).toEqual({
            kind: "added",
            lines: [1],
            inner: [],
            removedBlocks: [],
        });
    });

    it("describes invalid diff payloads", () => {
        expect(describeDiffPaint(undefined)).toBe("missing");
        expect(
            describeDiffPaint({ kind: "added", lines: "nope", inner: [], removedBlocks: [] }),
        ).toBe("bad-lines");
    });
});
