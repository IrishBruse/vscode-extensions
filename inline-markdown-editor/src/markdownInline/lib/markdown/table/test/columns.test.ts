import { describe, expect, it } from "vite-plus/test";
import { fitColumnWidths, tableCellMeasureText } from "../columns";

describe("fitColumnWidths", () => {
    it("keeps each column at its content width when the table fits", () => {
        expect(fitColumnWidths([40, 80, 120], [10, 20, 30], 300)).toEqual([40, 80, 120]);
    });

    it("shrinks only the widest column down to the free space", () => {
        expect(fitColumnWidths([50, 80, 400], [20, 30, 40], 300)).toEqual([50, 80, 170]);
    });

    it("shrinks the next column when the widest column is at its longest word", () => {
        expect(fitColumnWidths([200, 200, 400], [50, 50, 100], 300)).toEqual([50, 150, 100]);
    });

    it("scales every column when the longest words still overflow", () => {
        expect(fitColumnWidths([200, 200, 200], [150, 150, 150], 300)).toEqual([100, 100, 100]);
    });

    it("gives the leftover pixel to the wider column", () => {
        expect(fitColumnWidths([300, 100], [200, 80], 150)).toEqual([107, 43]);
    });

    it("keeps a positive width when the editor is narrower than the column count", () => {
        const widths = fitColumnWidths([50, 50, 50], [40, 40, 40], 2);
        expect(widths.reduce((total, width) => total + width, 0)).toBe(2);
        expect(widths.every((width) => width >= 0)).toBe(true);
    });

    it("fits one column to the editor", () => {
        expect(fitColumnWidths([500], [40], 120)).toEqual([120]);
        expect(fitColumnWidths([80], [40], 120)).toEqual([80]);
    });

    it("returns an empty list for no columns", () => {
        expect(fitColumnWidths([], [], 100)).toEqual([]);
    });

    it("returns zeros when the editor width is zero", () => {
        expect(fitColumnWidths([10, 10], [4, 4], 0)).toEqual([0, 0]);
    });
});

describe("tableCellMeasureText", () => {
    it("reads textContent so a hidden cell still reports its words", () => {
        expect(tableCellMeasureText({ textContent: "Alignment" })).toBe("Alignment");
        expect(tableCellMeasureText({ textContent: "  Extra\u00a0detail  " })).toBe("Extra detail");
        expect(tableCellMeasureText({ textContent: null })).toBe("");
    });
});
