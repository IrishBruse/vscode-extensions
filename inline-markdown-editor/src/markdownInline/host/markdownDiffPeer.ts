import { TabInputCustom, TabInputText, TabInputTextDiff, Uri, window } from "vscode";

export interface MarkdownDiffPeer {
    readonly role: "original" | "modified";
    readonly other: Uri;
}

export function sameMarkdownResource(left: Uri, right: Uri): boolean {
    return (
        left.scheme === right.scheme &&
        left.path === right.path &&
        (left.authority ?? "") === (right.authority ?? "") &&
        (left.query ?? "") === (right.query ?? "") &&
        (left.fragment ?? "") === (right.fragment ?? "")
    );
}

function isUriLike(value: unknown): value is Uri {
    return (
        !!value &&
        typeof value === "object" &&
        typeof (value as Uri).scheme === "string" &&
        typeof (value as Uri).path === "string"
    );
}

interface DiffPair {
    readonly original: Uri;
    readonly modified: Uri;
}

function collectPairs(input: unknown, into: DiffPair[]): void {
    if (!input || typeof input !== "object") {
        return;
    }
    const record = input as Record<string, unknown>;
    if (isUriLike(record.original) && isUriLike(record.modified)) {
        into.push({ original: record.original, modified: record.modified });
    }
    if (isUriLike(record.base) && isUriLike(record.result)) {
        into.push({ original: record.base, modified: record.result });
    }
    for (const listKey of ["resources", "textDiffs"] as const) {
        if (!Array.isArray(record[listKey])) {
            continue;
        }
        for (const resource of record[listKey]) {
            collectPairs(resource, into);
        }
    }
}

/** URIs shown by a tab input, including text/custom tabs and diff/merge pairs. */
export function urisFromTabInput(input: unknown): Uri[] {
    if (input instanceof TabInputCustom || input instanceof TabInputText) {
        return [input.uri];
    }
    if (input instanceof TabInputTextDiff) {
        return [input.original, input.modified];
    }
    const pairs: DiffPair[] = [];
    collectPairs(input, pairs);
    const uris: Uri[] = [];
    for (const pair of pairs) {
        uris.push(pair.original, pair.modified);
    }
    return uris;
}

export function hasStandaloneMarkdownTab(uri: Uri): boolean {
    for (const group of window.tabGroups.all) {
        for (const tab of group.tabs) {
            const input = tab.input;
            if (
                (input instanceof TabInputCustom || input instanceof TabInputText) &&
                sameMarkdownResource(input.uri, uri)
            ) {
                return true;
            }
        }
    }
    return false;
}

export function markdownDiffPeer(uri: Uri): MarkdownDiffPeer | undefined {
    for (const group of window.tabGroups.all) {
        for (const tab of group.tabs) {
            const pairs: DiffPair[] = [];
            collectPairs(tab.input, pairs);
            for (const pair of pairs) {
                if (
                    sameMarkdownResource(pair.modified, uri) &&
                    !sameMarkdownResource(pair.original, uri)
                ) {
                    return { role: "modified", other: pair.original };
                }
                if (
                    sameMarkdownResource(pair.original, uri) &&
                    !sameMarkdownResource(pair.modified, uri)
                ) {
                    return { role: "original", other: pair.modified };
                }
            }
        }
    }
    return undefined;
}
