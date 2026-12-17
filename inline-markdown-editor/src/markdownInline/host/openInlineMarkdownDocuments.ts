import type { Disposable, Uri } from "vscode";

const openInlineMarkdownUris = new Set<string>();
let onChange: (() => void) | undefined;

export function setOpenInlineMarkdownDocumentsListener(listener: (() => void) | undefined): void {
    onChange = listener;
}

export function noteOpenInlineMarkdownDocument(uri: Uri): Disposable {
    const key = uri.toString();
    openInlineMarkdownUris.add(key);
    onChange?.();
    return {
        dispose: () => {
            openInlineMarkdownUris.delete(key);
            onChange?.();
        },
    };
}

export function isOpenInlineMarkdownUri(uri: Uri): boolean {
    return openInlineMarkdownUris.has(uri.toString());
}

/** Test helper: clear tracked open documents. */
export function resetOpenInlineMarkdownDocuments(): void {
    openInlineMarkdownUris.clear();
}
