import { TabInputCustom, TabInputText, TabInputTextDiff, Uri, window } from "vscode";
import { asCustomTabInput, asTextDiffTabInput, urisFromTabInput } from "./markdownDiffPeer";
import { MARKDOWN_INLINE_VIEW_TYPE } from "./MarkdownInlineProvider";
import {
    getFocusedInlineMarkdownUri,
    isOpenInlineMarkdownUri,
} from "./openInlineMarkdownDocuments";

export function isMarkdownUri(uri: Uri): boolean {
    return uri.path.toLowerCase().endsWith(".md");
}

function preferOpenInlineUri(uris: readonly Uri[]): Uri | undefined {
    const markdown = uris.filter((uri) => isMarkdownUri(uri) && isOpenInlineMarkdownUri(uri));
    if (markdown.length === 0) {
        return undefined;
    }
    if (markdown.length === 1) {
        return markdown[0];
    }
    return markdown.find((uri) => uri.scheme === "file") ?? markdown[0];
}

export function getActiveMarkdownUri(): Uri | undefined {
    const activeTab = window.tabGroups.activeTabGroup.activeTab;
    const input = activeTab?.input;

    const custom = asCustomTabInput(input);
    if (custom?.viewType === MARKDOWN_INLINE_VIEW_TYPE && isMarkdownUri(custom.uri)) {
        return custom.uri;
    }

    if (input instanceof TabInputCustom && input.viewType === MARKDOWN_INLINE_VIEW_TYPE) {
        return input.uri;
    }

    if (input instanceof TabInputText && isMarkdownUri(input.uri)) {
        return input.uri;
    }

    const textDiff = asTextDiffTabInput(input);
    if (textDiff) {
        if (isMarkdownUri(textDiff.modified)) {
            return textDiff.modified;
        }
        if (isMarkdownUri(textDiff.original)) {
            return textDiff.original;
        }
    }

    if (input instanceof TabInputTextDiff) {
        if (isMarkdownUri(input.modified)) {
            return input.modified;
        }
        if (isMarkdownUri(input.original)) {
            return input.original;
        }
    }

    const focused = getFocusedInlineMarkdownUri();
    if (focused && isMarkdownUri(focused)) {
        return focused;
    }

    const fromOpenInline = preferOpenInlineUri(urisFromTabInput(input));
    if (fromOpenInline) {
        return fromOpenInline;
    }

    const editor = window.activeTextEditor;
    if (editor && isMarkdownUri(editor.document.uri)) {
        return editor.document.uri;
    }

    return undefined;
}
