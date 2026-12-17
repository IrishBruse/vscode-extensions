import { commands, ExtensionContext, TabInputCustom, window } from "vscode";
import { urisFromTabInput } from "./markdownDiffPeer";
import { MARKDOWN_INLINE_VIEW_TYPE } from "./MarkdownInlineProvider";
import {
    isOpenInlineMarkdownUri,
    setOpenInlineMarkdownDocumentsListener,
} from "./openInlineMarkdownDocuments";

export const INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT = "inlineMarkdownEditor.active";

export function isInlineMarkdownEditorTabInput(input: unknown): boolean {
    return input instanceof TabInputCustom && input.viewType === MARKDOWN_INLINE_VIEW_TYPE;
}

export function isInlineMarkdownEditorActive(): boolean {
    const input = window.tabGroups.activeTabGroup.activeTab?.input;
    if (isInlineMarkdownEditorTabInput(input)) {
        return true;
    }
    for (const uri of urisFromTabInput(input)) {
        if (isOpenInlineMarkdownUri(uri)) {
            return true;
        }
    }
    return false;
}

export function syncInlineMarkdownEditorActiveContext(): void {
    void commands.executeCommand(
        "setContext",
        INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
        isInlineMarkdownEditorActive(),
    );
}

export function registerInlineMarkdownEditorActiveContext(context: ExtensionContext): void {
    setOpenInlineMarkdownDocumentsListener(() => {
        syncInlineMarkdownEditorActiveContext();
    });
    syncInlineMarkdownEditorActiveContext();
    context.subscriptions.push(
        {
            dispose: () => {
                setOpenInlineMarkdownDocumentsListener(undefined);
            },
        },
        window.tabGroups.onDidChangeTabs(() => {
            syncInlineMarkdownEditorActiveContext();
        }),
        window.tabGroups.onDidChangeTabGroups(() => {
            syncInlineMarkdownEditorActiveContext();
        }),
    );
}
