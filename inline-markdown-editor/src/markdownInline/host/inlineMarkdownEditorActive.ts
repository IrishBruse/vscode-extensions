import { commands, ExtensionContext, window } from "vscode";
import { asCustomTabInput, urisFromTabInput } from "./markdownDiffPeer";
import { MARKDOWN_INLINE_VIEW_TYPE } from "./MarkdownInlineProvider";
import {
    getFocusedInlineMarkdownUri,
    isOpenInlineMarkdownUri,
    onOpenInlineMarkdownDocumentsChange,
} from "./openInlineMarkdownDocuments";

export const INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT = "inlineMarkdownEditor.active";

export function isInlineMarkdownEditorTabInput(input: unknown): boolean {
    return asCustomTabInput(input)?.viewType === MARKDOWN_INLINE_VIEW_TYPE;
}

export function isInlineMarkdownEditorActive(): boolean {
    const input = window.tabGroups.activeTabGroup.activeTab?.input;
    if (isInlineMarkdownEditorTabInput(input)) {
        return true;
    }
    const tabUris = urisFromTabInput(input);
    for (const uri of tabUris) {
        if (isOpenInlineMarkdownUri(uri)) {
            return true;
        }
    }
    if (input !== undefined && tabUris.length > 0) {
        return false;
    }
    const focused = getFocusedInlineMarkdownUri();
    return focused !== undefined && isOpenInlineMarkdownUri(focused);
}

export function syncInlineMarkdownEditorActiveContext(): void {
    void commands.executeCommand(
        "setContext",
        INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
        isInlineMarkdownEditorActive(),
    );
}

export function registerInlineMarkdownEditorActiveContext(context: ExtensionContext): void {
    syncInlineMarkdownEditorActiveContext();
    context.subscriptions.push(
        onOpenInlineMarkdownDocumentsChange(() => {
            syncInlineMarkdownEditorActiveContext();
        }),
        window.tabGroups.onDidChangeTabs(() => {
            syncInlineMarkdownEditorActiveContext();
        }),
        window.tabGroups.onDidChangeTabGroups(() => {
            syncInlineMarkdownEditorActiveContext();
        }),
    );
}
