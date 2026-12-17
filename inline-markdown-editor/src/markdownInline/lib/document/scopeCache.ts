import { paintWindowMargin } from "./paintWindow";
import { blockSafeParseSpan, computeLineStarts, lineCountOf, type ParseNeed } from "./parseWindow";
import { parseScopes, parseScopesRange } from "./scopes";
import type { Scope, TextRange } from "./types";

export const fullPaintLineLimit = 2000;

export interface ScopeEntry {
    readonly version: number;
    readonly text: string;
    readonly scopes: readonly Scope[];
    readonly covered: readonly TextRange[];
}

interface Segment {
    readonly startOffset: number;
    readonly endOffset: number;
    readonly scopes: readonly Scope[];
}

interface CacheRecord {
    version: number;
    text: string;
    scopes: readonly Scope[];
    covered: readonly TextRange[];
    segments: Segment[] | undefined;
    lineStarts: number[] | undefined;
}

const entries = new Map<string, CacheRecord>();

function lineNumberAt(source: string, offset: number, starts?: readonly number[]): number {
    if (starts && starts.length > 0) {
        let low = 0;
        let high = starts.length - 1;
        while (low < high) {
            const mid = Math.ceil((low + high + 1) / 2);
            const at = starts[mid] ?? 0;
            if (at <= offset) {
                low = mid;
            } else {
                high = mid - 1;
            }
        }
        return low + 1;
    }
    let line = 1;
    const end = Math.min(Math.max(0, offset), source.length);
    for (let index = 0; index < end; index += 1) {
        if (source.charCodeAt(index) === 10) {
            line += 1;
        }
    }
    return line;
}

function uncovered(segments: readonly Segment[], start: number, end: number): TextRange[] {
    const sorted = [...segments].sort(
        (left, right) => left.startOffset - right.startOffset || left.endOffset - right.endOffset,
    );
    const gaps: TextRange[] = [];
    let cursor = start;
    for (const segment of sorted) {
        if (segment.endOffset <= cursor) {
            continue;
        }
        if (segment.startOffset >= end) {
            break;
        }
        if (segment.startOffset > cursor) {
            gaps.push({ start: cursor, end: Math.min(segment.startOffset, end) });
        }
        cursor = Math.max(cursor, segment.endOffset);
        if (cursor >= end) {
            return gaps;
        }
    }
    if (cursor < end) {
        gaps.push({ start: cursor, end });
    }
    return gaps;
}

function mergeScopes(segments: readonly Segment[]): Scope[] {
    const merged: Scope[] = [];
    const seen = new Set<string>();
    const scopes = segments.flatMap((segment) => segment.scopes);
    scopes.sort((left, right) => left.start - right.start || right.end - left.end);
    for (const scope of scopes) {
        const key = `${scope.kind}:${scope.start}:${scope.end}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        merged.push(scope);
    }
    return merged;
}

function ensureLineStarts(entry: CacheRecord): number[] {
    if (entry.lineStarts === undefined) {
        entry.lineStarts = computeLineStarts(entry.text);
    }
    return entry.lineStarts;
}

function headNeed(text: string, starts: readonly number[], lineCount: number): ParseNeed {
    const endLine = Math.min(lineCount, Math.max(1, paintWindowMargin));
    return {
        startLine: 1,
        endLine,
        startOffset: 0,
        endOffset: starts[endLine] ?? text.length,
        lineCount,
    };
}

function ensureWindow(entry: CacheRecord, need: ParseNeed): ScopeEntry {
    const starts = ensureLineStarts(entry);
    const span = blockSafeParseSpan(entry.text, need, starts);
    const segments = entry.segments ?? [];
    for (const gap of uncovered(segments, span.startOffset, span.endOffset)) {
        if (gap.end <= gap.start) {
            continue;
        }
        segments.push({
            startOffset: gap.start,
            endOffset: gap.end,
            scopes: parseScopesRange(
                entry.text,
                gap.start,
                gap.end,
                lineNumberAt(entry.text, gap.start, starts),
            ),
        });
    }
    segments.sort(
        (left, right) => left.startOffset - right.startOffset || left.endOffset - right.endOffset,
    );
    entry.segments = segments;
    entry.covered = segments.map((segment) => ({
        start: segment.startOffset,
        end: segment.endOffset,
    }));
    entry.scopes = mergeScopes(segments);
    return entry;
}

function windowedEntry(version: number, text: string): CacheRecord {
    return {
        version,
        text,
        scopes: [],
        covered: [],
        segments: [],
        lineStarts: undefined,
    };
}

export function cachedScopes(
    key: string,
    version: number,
    read: () => string,
    need?: ParseNeed,
): ScopeEntry {
    const found = entries.get(key);
    if (found && found.version === version) {
        if (!need || need.lineCount <= fullPaintLineLimit || found.segments === undefined) {
            return found;
        }
        return ensureWindow(found, need);
    }
    const text = read();
    if (need && need.lineCount > fullPaintLineLimit) {
        const entry = windowedEntry(version, text);
        entries.set(key, entry);
        return ensureWindow(entry, need);
    }
    const starts = computeLineStarts(text);
    const lineCount = lineCountOf(text, starts);
    if (lineCount > fullPaintLineLimit) {
        const windowNeed = need ?? headNeed(text, starts, lineCount);
        const entry = windowedEntry(version, text);
        entry.lineStarts = starts;
        entries.set(key, entry);
        return ensureWindow(entry, windowNeed);
    }
    const entry: CacheRecord = {
        version,
        text,
        scopes: parseScopes(text),
        covered: [{ start: 0, end: text.length }],
        segments: undefined,
        lineStarts: undefined,
    };
    entries.set(key, entry);
    return entry;
}

export function releaseScopes(key: string): void {
    entries.delete(key);
}
