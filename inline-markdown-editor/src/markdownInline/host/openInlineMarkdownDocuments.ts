import { Uri, type Disposable } from "vscode";

const openInlineMarkdownUris = new Set<string>();
const onChangeListeners = new Set<() => void>();
let focusedInlineMarkdownUri: string | undefined;

export function noteFocusedInlineMarkdownDocument(uri: Uri | undefined): void {
    focusedInlineMarkdownUri = uri?.toString();
}

export function getFocusedInlineMarkdownUri(): Uri | undefined {
    if (!focusedInlineMarkdownUri) {
        return undefined;
    }
    return Uri.parse(focusedInlineMarkdownUri);
}

/** @deprecated Use {@link onOpenInlineMarkdownDocumentsChange}. */
export function setOpenInlineMarkdownDocumentsListener(listener: (() => void) | undefined): void {
    if (listener) {
        onChangeListeners.add(listener);
    }
}

export function onOpenInlineMarkdownDocumentsChange(listener: () => void): Disposable {
    onChangeListeners.add(listener);
    return {
        dispose: () => {
            onChangeListeners.delete(listener);
        },
    };
}

function notifyOpenInlineMarkdownChange(): void {
    for (const listener of onChangeListeners) {
        listener();
    }
}

export function noteOpenInlineMarkdownDocument(uri: Uri): Disposable {
    const key = uri.toString();
    openInlineMarkdownUris.add(key);
    notifyOpenInlineMarkdownChange();
    return {
        dispose: () => {
            openInlineMarkdownUris.delete(key);
            notifyOpenInlineMarkdownChange();
        },
    };
}

export function isOpenInlineMarkdownUri(uri: Uri): boolean {
    return openInlineMarkdownUris.has(uri.toString());
}

/** Both git and file URIs for one path are open in inline custom editors. */
export function hasOpenInlineGitFilePair(path: string): boolean {
    let git = false;
    let file = false;
    for (const openKey of openInlineMarkdownUris) {
        const candidate = Uri.parse(openKey);
        if (candidate.path !== path) {
            continue;
        }
        if (candidate.scheme === "git") {
            git = true;
        }
        if (candidate.scheme === "file") {
            file = true;
        }
    }
    return git && file;
}

/** Other side of a git/file pair when both are open in the inline custom editor. */
export function findOpenInlineMarkdownPeer(uri: Uri): Uri | undefined {
    if (uri.scheme !== "git" && uri.scheme !== "file") {
        return undefined;
    }
    const otherScheme = uri.scheme === "git" ? "file" : "git";
    for (const openKey of openInlineMarkdownUris) {
        const candidate = Uri.parse(openKey);
        if (candidate.path === uri.path && candidate.scheme === otherScheme) {
            return candidate;
        }
    }
    return undefined;
}

/** Test helper: clear tracked open documents. */
export function resetOpenInlineMarkdownDocuments(): void {
    openInlineMarkdownUris.clear();
    focusedInlineMarkdownUri = undefined;
}
