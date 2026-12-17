import type { DiffPaint } from "./lineChanges";

export const DIFF_DEBUG_PREFIX = "[inline-md-diff]";

export function diffPaintSummary(paint: DiffPaint | undefined): Record<string, unknown> {
    if (!paint) {
        return { paint: null };
    }
    return {
        kind: paint.kind,
        lines: [...paint.lines],
        inner: paint.inner.map((span) => ({ ...span })),
        removedBlocks: paint.removedBlocks.map((block) => ({
            beforeLine: block.beforeLine,
            textLines: block.text.split("\n").length,
            textPreview: block.text.slice(0, 80),
        })),
    };
}

export function logDiff(scope: string, detail: Record<string, unknown> = {}): void {
    console.log(DIFF_DEBUG_PREFIX, scope, detail);
}

export function describeDiffPaint(value: unknown): string | undefined {
    if (value === undefined) {
        return "missing";
    }
    if (typeof value !== "object" || value === null) {
        return `not-object:${typeof value}`;
    }
    const record = value as Record<string, unknown>;
    if (record.kind !== "added" && record.kind !== "removed") {
        return `bad-kind:${String(record.kind)}`;
    }
    if (!Array.isArray(record.lines) || !record.lines.every((line) => typeof line === "number")) {
        return "bad-lines";
    }
    if (!Array.isArray(record.inner)) {
        return "bad-inner";
    }
    if (!Array.isArray(record.removedBlocks)) {
        return "bad-removedBlocks";
    }
    return undefined;
}
