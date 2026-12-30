import {
    TabInputCustom,
    TabInputText,
    TabInputTextDiff,
    Uri,
    window,
    workspace,
    type Tab,
} from "vscode";
import {
    findOpenInlineMarkdownPeer,
    hasOpenInlineGitFilePair,
} from "./openInlineMarkdownDocuments";

const INLINE_MARKDOWN_VIEW_TYPE = "inline-markdown-editor.markdownInline";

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

/** VS Code sometimes delivers tab inputs as plain objects; `instanceof` then fails. */
export function asCustomTabInput(
    input: unknown,
): { readonly viewType: string; readonly uri: Uri } | undefined {
    if (input instanceof TabInputCustom) {
        return input;
    }
    if (!input || typeof input !== "object") {
        return undefined;
    }
    const record = input as Record<string, unknown>;
    if (typeof record.viewType !== "string" || !isUriLike(record.uri)) {
        return undefined;
    }
    return { viewType: record.viewType, uri: record.uri };
}

function asTextTabInput(input: unknown): { readonly uri: Uri } | undefined {
    if (input instanceof TabInputText) {
        return input;
    }
    if (!input || typeof input !== "object") {
        return undefined;
    }
    const record = input as Record<string, unknown>;
    if (isUriLike(record.uri) && record.viewType === undefined) {
        return { uri: record.uri };
    }
    return undefined;
}

export function asTextDiffTabInput(
    input: unknown,
): { readonly original: Uri; readonly modified: Uri } | undefined {
    if (input instanceof TabInputTextDiff) {
        return input;
    }
    if (!input || typeof input !== "object") {
        return undefined;
    }
    const record = input as Record<string, unknown>;
    if (isUriLike(record.original) && isUriLike(record.modified)) {
        return { original: record.original, modified: record.modified };
    }
    return undefined;
}

/** Path key for pairing `git:` documents with the workspace `file:` copy. */
export function markdownPathKey(uri: Uri): string | undefined {
    if (uri.scheme === "file" || uri.scheme === "git") {
        return uri.path;
    }
    return undefined;
}

function allEditorTabs(): Tab[] {
    return window.tabGroups.all.flatMap((group) => [...group.tabs]);
}

function tabGroupsForView(viewColumn: number | undefined): typeof window.tabGroups.all {
    const all = window.tabGroups.all;
    if (viewColumn === undefined) {
        return all;
    }
    const matched = all.filter((group) => group.viewColumn === viewColumn);
    return matched.length > 0 ? matched : all;
}

function tabsForView(viewColumn: number | undefined): Tab[] {
    return tabGroupsForView(viewColumn).flatMap((group) => [...group.tabs]);
}

function pairFromInlineCustomEditors(tabs: readonly Tab[]): DiffPair | undefined {
    let gitUri: Uri | undefined;
    let fileUri: Uri | undefined;
    for (const tab of tabs) {
        const custom = asCustomTabInput(tab.input);
        if (!custom || custom.viewType !== INLINE_MARKDOWN_VIEW_TYPE) {
            continue;
        }
        const pathKey = markdownPathKey(custom.uri);
        if (!pathKey) {
            continue;
        }
        if (custom.uri.scheme === "git") {
            gitUri = custom.uri;
        }
        if (custom.uri.scheme === "file") {
            fileUri = custom.uri;
        }
    }
    if (gitUri && fileUri && gitUri.path === fileUri.path) {
        return { original: gitUri, modified: fileUri };
    }
    return undefined;
}

function pairFromWorkspaceDocuments(path: string): DiffPair | undefined {
    let gitUri: Uri | undefined;
    let fileUri: Uri | undefined;
    for (const document of workspace.textDocuments) {
        if (document.uri.path !== path) {
            continue;
        }
        if (document.uri.scheme === "git") {
            gitUri = document.uri;
        }
        if (document.uri.scheme === "file") {
            fileUri = document.uri;
        }
    }
    if (!gitUri || !fileUri) {
        return undefined;
    }
    return { original: gitUri, modified: fileUri };
}

function peerFromOpenInlineEditors(uri: Uri): MarkdownDiffPeer | undefined {
    const other = findOpenInlineMarkdownPeer(uri);
    if (!other) {
        return undefined;
    }
    const pair =
        uri.scheme === "git"
            ? { original: uri, modified: other }
            : { original: other, modified: uri };
    return roleInPair(uri, pair);
}

export function hasExplicitTextEditorTab(uri: Uri): boolean {
    for (const tab of allEditorTabs()) {
        const text = asTextTabInput(tab.input);
        if (text && sameMarkdownResource(text.uri, uri)) {
            return true;
        }
    }
    return false;
}

function pairsInTabGroup(tabs: readonly Tab[]): DiffPair[] {
    const pairs: DiffPair[] = [];
    for (const tab of tabs) {
        const textDiff = asTextDiffTabInput(tab.input);
        if (textDiff) {
            pairs.push(textDiff);
        }
        collectPairs(tab.input, pairs);
    }
    const customPair = pairFromInlineCustomEditors(tabs);
    if (customPair) {
        pairs.push(customPair);
    }
    return pairs;
}

function roleInPair(uri: Uri, pair: DiffPair): MarkdownDiffPeer | undefined {
    if (sameMarkdownResource(pair.modified, uri) && !sameMarkdownResource(pair.original, uri)) {
        return { role: "modified", other: pair.original };
    }
    if (sameMarkdownResource(pair.original, uri) && !sameMarkdownResource(pair.modified, uri)) {
        return { role: "original", other: pair.modified };
    }
    const key = markdownPathKey(uri);
    if (!key || pair.original.path !== pair.modified.path || pair.original.path !== key) {
        return undefined;
    }
    if (uri.scheme === "file") {
        return { role: "modified", other: pair.original };
    }
    if (uri.scheme === "git") {
        return { role: "original", other: pair.modified };
    }
    return undefined;
}

/** URIs shown by a tab input, including text/custom tabs and diff/merge pairs. */
export function urisFromTabInput(input: unknown): Uri[] {
    const custom = asCustomTabInput(input);
    if (custom) {
        return [custom.uri];
    }
    if (input instanceof TabInputText) {
        return [input.uri];
    }
    const textDiff = asTextDiffTabInput(input);
    if (textDiff) {
        return [textDiff.original, textDiff.modified];
    }
    const text = asTextTabInput(input);
    if (text) {
        return [text.uri];
    }
    const pairs: DiffPair[] = [];
    collectPairs(input, pairs);
    const uris: Uri[] = [];
    for (const pair of pairs) {
        uris.push(pair.original, pair.modified);
    }
    return uris;
}

function tabShowsUriAsDiff(input: unknown, uri: Uri): boolean {
    const pairs: DiffPair[] = [];
    const textDiff = asTextDiffTabInput(input);
    if (textDiff) {
        pairs.push(textDiff);
    }
    collectPairs(input, pairs);
    return pairs.some((pair) => roleInPair(uri, pair) !== undefined);
}

/**
 * A normal file tab for this URI.
 * Diff sides are not standalone: a text-diff tab is not a file tab, and a
 * git/file custom-editor pair in the same group is a side-by-side diff.
 */
export function hasIndependentStandaloneMarkdownTab(uri: Uri, viewColumn?: number): boolean {
    for (const group of tabGroupsForView(viewColumn)) {
        const inlinePair = pairFromInlineCustomEditors(group.tabs);
        for (const tab of group.tabs) {
            const input = tab.input;
            const text = asTextTabInput(input);
            if (text && sameMarkdownResource(text.uri, uri)) {
                return true;
            }
            const custom = asCustomTabInput(input);
            if (
                !custom ||
                custom.viewType !== INLINE_MARKDOWN_VIEW_TYPE ||
                !sameMarkdownResource(custom.uri, uri)
            ) {
                continue;
            }
            if (inlinePair && roleInPair(uri, inlinePair)) {
                continue;
            }
            return true;
        }
    }
    return false;
}

export function hasStandaloneMarkdownTab(uri: Uri): boolean {
    let sawUri = false;
    const globalInlinePair = pairFromInlineCustomEditors(allEditorTabs());
    for (const group of window.tabGroups.all) {
        const inlinePair = pairFromInlineCustomEditors(group.tabs) ?? globalInlinePair;
        for (const tab of group.tabs) {
            const input = tab.input;
            const text = asTextTabInput(input);
            if (text && sameMarkdownResource(text.uri, uri)) {
                return true;
            }
            const custom = asCustomTabInput(input);
            if (!custom || custom.viewType !== INLINE_MARKDOWN_VIEW_TYPE) {
                continue;
            }
            if (!sameMarkdownResource(custom.uri, uri)) {
                continue;
            }
            sawUri = true;
            if (inlinePair && roleInPair(uri, inlinePair)) {
                continue;
            }
            return true;
        }
    }
    return !sawUri;
}

export function activeTabInputForView(viewColumn?: number): unknown {
    if (viewColumn !== undefined) {
        const group = window.tabGroups.all.find((entry) => entry.viewColumn === viewColumn);
        if (group?.activeTab) {
            return group.activeTab.input;
        }
    }
    return window.tabGroups.activeTabGroup.activeTab?.input;
}

export function isStandaloneMarkdownTabInput(
    input: unknown,
    uri: Uri,
    viewColumn?: number,
): boolean {
    const text = asTextTabInput(input);
    if (text && sameMarkdownResource(text.uri, uri)) {
        return true;
    }
    const custom = asCustomTabInput(input);
    if (
        !custom ||
        custom.viewType !== INLINE_MARKDOWN_VIEW_TYPE ||
        !sameMarkdownResource(custom.uri, uri)
    ) {
        return false;
    }
    const pair = pairFromInlineCustomEditors(tabsForView(viewColumn));
    return !(pair && roleInPair(uri, pair));
}

export function isMarkdownDiffTabInput(input: unknown, uri: Uri): boolean {
    return tabShowsUriAsDiff(input, uri);
}

export function markdownDiffPeer(uri: Uri, viewColumn?: number): MarkdownDiffPeer | undefined {
    if (hasExplicitTextEditorTab(uri)) {
        return undefined;
    }
    const groups = tabGroupsForView(viewColumn);
    for (const group of groups) {
        for (const pair of pairsInTabGroup(group.tabs)) {
            const role = roleInPair(uri, pair);
            if (role) {
                return role;
            }
        }
    }
    const viewTabs = tabsForView(viewColumn);
    const viewCustom = pairFromInlineCustomEditors(viewTabs);
    if (viewCustom) {
        const role = roleInPair(uri, viewCustom);
        if (role) {
            return role;
        }
    }
    const matchedView =
        viewColumn !== undefined &&
        window.tabGroups.all.some((group) => group.viewColumn === viewColumn);
    if (matchedView && viewTabs.length > 0) {
        const viewHasDiff = viewTabs.some((tab) => tabShowsUriAsDiff(tab.input, uri));
        if (!viewHasDiff && !viewCustom) {
            return undefined;
        }
    }
    const openInline = peerFromOpenInlineEditors(uri);
    if (openInline) {
        return openInline;
    }
    const key = markdownPathKey(uri);
    if (key && hasOpenInlineGitFilePair(key)) {
        const documents = pairFromWorkspaceDocuments(key);
        if (documents) {
            const role = roleInPair(uri, documents);
            if (role) {
                return role;
            }
        }
    }
    return undefined;
}

/** Snapshot open tabs for diff troubleshooting logs. */
export function markdownDiffTabSnapshot(): object[] {
    return window.tabGroups.all.flatMap((group, groupIndex) =>
        group.tabs.map((tab, tabIndex) => {
            const input = tab.input;
            const base = {
                group: groupIndex,
                tab: tabIndex,
                inputKind:
                    input instanceof TabInputTextDiff
                        ? "textDiff"
                        : input instanceof TabInputCustom
                          ? "custom"
                          : input instanceof TabInputText
                            ? "text"
                            : typeof input,
            };
            const custom = asCustomTabInput(input);
            if (custom) {
                return {
                    ...base,
                    viewType: custom.viewType,
                    scheme: custom.uri.scheme,
                    path: custom.uri.path,
                };
            }
            if (input instanceof TabInputText) {
                return { ...base, scheme: input.uri.scheme, path: input.uri.path };
            }
            const textDiff = asTextDiffTabInput(input);
            if (textDiff) {
                return {
                    ...base,
                    inputKind: "textDiff",
                    original: textDiff.original.toString(),
                    modified: textDiff.modified.toString(),
                };
            }
            return {
                ...base,
                uris: urisFromTabInput(input).map((entry) => entry.toString()),
            };
        }),
    );
}
