import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { commands, TabInputCustom, TabInputText, Uri, window } from "vscode";
import { MARKDOWN_INLINE_VIEW_TYPE } from "./MarkdownInlineProvider";
import {
    INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
    isInlineMarkdownEditorTabInput,
    syncInlineMarkdownEditorActiveContext,
} from "./inlineMarkdownEditorActive";
import {
    noteFocusedInlineMarkdownDocument,
    noteOpenInlineMarkdownDocument,
    resetOpenInlineMarkdownDocuments,
} from "./openInlineMarkdownDocuments";

const setActiveTab = (activeTab: { input: unknown } | undefined): void => {
    (window.tabGroups as unknown as { activeTabGroup: unknown }).activeTabGroup = { activeTab };
};

describe("inlineMarkdownEditorActive", () => {
    beforeEach(() => {
        setActiveTab(undefined);
        resetOpenInlineMarkdownDocuments();
        vi.mocked(commands.executeCommand).mockClear();
    });

    describe("isInlineMarkdownEditorTabInput", () => {
        it("matches the inline markdown custom editor tab", () => {
            const input = new TabInputCustom(
                Uri.file("/proj/readme.md"),
                MARKDOWN_INLINE_VIEW_TYPE,
            );
            expect(isInlineMarkdownEditorTabInput(input)).toBe(true);
        });

        it("matches plain-object custom tab inputs", () => {
            expect(
                isInlineMarkdownEditorTabInput({
                    viewType: MARKDOWN_INLINE_VIEW_TYPE,
                    uri: Uri.file("/proj/readme.md"),
                }),
            ).toBe(true);
        });

        it("rejects text tabs and other custom editors", () => {
            expect(
                isInlineMarkdownEditorTabInput(new TabInputText(Uri.file("/proj/readme.md"))),
            ).toBe(false);
            expect(
                isInlineMarkdownEditorTabInput(
                    new TabInputCustom(Uri.file("/proj/readme.md"), "other.view"),
                ),
            ).toBe(false);
            expect(isInlineMarkdownEditorTabInput(undefined)).toBe(false);
        });
    });

    describe("syncInlineMarkdownEditorActiveContext", () => {
        it("sets the context true when the active tab is the inline editor", () => {
            setActiveTab({
                input: new TabInputCustom(Uri.file("/proj/readme.md"), MARKDOWN_INLINE_VIEW_TYPE),
            });
            syncInlineMarkdownEditorActiveContext();
            expect(commands.executeCommand).toHaveBeenCalledWith(
                "setContext",
                INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
                true,
            );
        });

        it("sets the context false when the active tab is the text editor", () => {
            setActiveTab({ input: new TabInputText(Uri.file("/proj/readme.md")) });
            syncInlineMarkdownEditorActiveContext();
            expect(commands.executeCommand).toHaveBeenCalledWith(
                "setContext",
                INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
                false,
            );
        });

        it("sets the context true for a markdown diff that uses the inline editor", () => {
            const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
            const modified = Uri.file("/proj/readme.md");
            const open = noteOpenInlineMarkdownDocument(modified);
            setActiveTab({ input: { original, modified } });
            syncInlineMarkdownEditorActiveContext();
            expect(commands.executeCommand).toHaveBeenCalledWith(
                "setContext",
                INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
                true,
            );
            open.dispose();
        });

        it("sets the context false when a non-markdown tab is active", () => {
            const markdown = Uri.file("/proj/readme.md");
            markdown.toString = () => "file:///proj/readme.md";
            const other = Uri.file("/proj/app.ts");
            other.toString = () => "file:///proj/app.ts";
            const open = noteOpenInlineMarkdownDocument(markdown);
            noteFocusedInlineMarkdownDocument(markdown);
            setActiveTab({ input: new TabInputText(other) });
            syncInlineMarkdownEditorActiveContext();
            expect(commands.executeCommand).toHaveBeenCalledWith(
                "setContext",
                INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
                false,
            );
            open.dispose();
        });

        it("sets the context false for a markdown diff without an open inline editor", () => {
            const original = Uri.from({ scheme: "git", path: "/proj/readme.md" });
            const modified = Uri.file("/proj/readme.md");
            setActiveTab({ input: { original, modified } });
            syncInlineMarkdownEditorActiveContext();
            expect(commands.executeCommand).toHaveBeenCalledWith(
                "setContext",
                INLINE_MARKDOWN_EDITOR_ACTIVE_CONTEXT,
                false,
            );
        });
    });
});
