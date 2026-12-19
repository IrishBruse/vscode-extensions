import * as monaco from "monaco-editor/editor/editor.api";
import { InlinePresentation } from "./decorations";
import { listGapAfterClass } from "./preview/listItemGap";
import { bindDragSelection, isDragSelecting, selectionEndBesideListGap } from "./selection";
import {
    bindMermaidCodeLens,
    installInlineKeybindings,
    installMonaco,
    readEditorFontSize,
} from "./monaco";
import { cachedScopes, fullPaintLineLimit } from "./document/scopeCache";
import { documentReplaceKind } from "./documentReplace";
import { beginTwoPhaseOpen } from "./editorBoot";
import { createLargeDocumentFit } from "./editorFit";
import { markdownFrontMatterLanguageId, readFrontMatter, skillMarkdownLanguageId } from "./skill";
import type { Scope } from "./document/types";
import { diffPaintSummary, logDiff } from "./diff/debug";
import type { DiffPaint } from "./diff/lineChanges";
import { tryRevealHeadingFragment } from "./markdown/link/fragment";

const largeDocStopRenderingLineAfter = 10_000;

export interface InlineEdit {
    start: number;
    endExclusive: number;
    text: string;
}

export interface MountInlineEditorOptions {
    text: string;
    documentUrl: string;
    readOnly?: boolean;
    skillFrontMatter?: boolean;
    listItemGap?: boolean;
    onEdit?: (edit: InlineEdit) => void;
    onHistory?: (command: "undo" | "redo") => void;
    onLink?: (href: string) => void;
    onOpenMermaidPreview?: (openLine: number) => void;
    onVisibleLine?: (line: number) => void;
    onReady?: () => void;
    /** Keep `inline-md-booting` until this settles (e.g. deferred editor.css). */
    deferRevealUntil?: Promise<void>;
    diff?: DiffPaint;
}

function exceedsPaintLineLimit(text: string): boolean {
    let lines = 1;
    for (let index = 0; index < text.length; index += 1) {
        if (text.charCodeAt(index) !== 10) {
            continue;
        }
        lines += 1;
        if (lines > fullPaintLineLimit) {
            return true;
        }
    }
    return false;
}

export interface InlineEditorHandle {
    destroy(): void;
    revealEditor(): void;
    setDocument(text: string): void;
    getDocument(): string;
    focus(): void;
    getCursor(): number;
    hasTextFocus(): boolean;
    setCursor(offset: number): void;
    select(from: number, to: number): void;
    setDiff(diff: DiffPaint | undefined): void;
    setListItemGap(enabled: boolean): void;
    revealLine(line: number): void;
}

function historyBindings(
    editor: monaco.editor.IStandaloneCodeEditor,
    onHistory: (command: "undo" | "redo") => void,
): void {
    const undo = monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyZ;
    const redo = monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyY;
    const redoShift = monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyZ;
    editor.addCommand(undo, () => {
        onHistory("undo");
    });
    editor.addCommand(redo, () => {
        onHistory("redo");
    });
    editor.addCommand(redoShift, () => {
        onHistory("redo");
    });
}

function toggledTaskMarker(source: string): string {
    const index = source.search(/[xX]/);
    if (index >= 0) {
        return `${source.slice(0, index)} ${source.slice(index + 1)}`;
    }
    return source.replace("[ ]", "[x]");
}

function linkHref(model: monaco.editor.ITextModel, position: number): string | undefined {
    let found: Scope | undefined;
    const lineCount = model.getLineCount();
    const clamped = Math.max(0, Math.min(position, model.getValueLength()));
    const line = model.getPositionAt(clamped).lineNumber;
    const { scopes } = cachedScopes(
        model.uri.toString(),
        model.getVersionId(),
        () => model.getValue(),
        lineCount > fullPaintLineLimit
            ? {
                  startLine: line,
                  endLine: line,
                  startOffset: model.getOffsetAt({ lineNumber: line, column: 1 }),
                  endOffset: model.getOffsetAt({
                      lineNumber: line,
                      column: model.getLineMaxColumn(line),
                  }),
                  lineCount,
              }
            : undefined,
    );
    for (const scope of scopes) {
        if (scope.kind !== "link" || !scope.url) {
            continue;
        }
        if (position < scope.start || position > scope.end) {
            continue;
        }
        if (!found || scope.end - scope.start < found.end - found.start) {
            found = scope;
        }
    }
    return found?.url;
}

function endOfLine(text: string): monaco.editor.EndOfLineSequence {
    if (text.includes("\r\n")) {
        return monaco.editor.EndOfLineSequence.CRLF;
    }
    return monaco.editor.EndOfLineSequence.LF;
}

export function mountInlineEditor(
    parent: HTMLElement,
    options: MountInlineEditorOptions,
): InlineEditorHandle {
    installMonaco();
    const hadRoot = parent.classList.contains("inline-md-root");
    parent.classList.add("inline-md-root", "inline-md-booting");
    let bootComplete = false;
    let revealFrame = 0;
    let revealInFlight = false;
    const finishBoot = (): void => {
        if (bootComplete) {
            return;
        }
        bootComplete = true;
        parent.classList.remove("inline-md-booting");
    };
    const unbindDragSelection = bindDragSelection(
        parent,
        () => {
            refresh();
            fitContent();
        },
        (point) => {
            holdListGapSelection(point);
        },
    );
    const column = document.createElement("div");
    column.className = "inline-md-column";
    parent.append(column);

    const usesSkillMarkdown = (): boolean => options.skillFrontMatter === true;
    const languageFor = (text: string): string => {
        if (usesSkillMarkdown()) {
            return skillMarkdownLanguageId;
        }
        return readFrontMatter(text) ? markdownFrontMatterLanguageId : "markdown";
    };
    const languageId = languageFor(options.text);
    const model = monaco.editor.createModel(options.text, languageId);
    model.setEOL(endOfLine(options.text));
    const largeDocument = model.getLineCount() > fullPaintLineLimit;
    const editor = monaco.editor.create(column, {
        model,
        theme: "inline-markdown",
        readOnly: options.readOnly === true,
        automaticLayout: false,
        wordWrap: "on",
        wrappingIndent: "same",
        wrappingStrategy: largeDocument ? "simple" : "advanced",
        scrollBeyondLastColumn: 0,
        stopRenderingLineAfter: largeDocument ? largeDocStopRenderingLineAfter : -1,
        lineNumbers: "on",
        glyphMargin: false,
        folding: false,
        lineDecorationsWidth: 16,
        lineNumbersMinChars: 3,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        overviewRulerLanes: 0,
        hideCursorInOverviewRuler: true,
        overviewRulerBorder: false,
        scrollbar: {
            vertical: "visible",
            horizontal: "hidden",
            useShadows: false,
            verticalScrollbarSize: 10,
            horizontalScrollbarSize: 0,
            handleMouseWheel: true,
            alwaysConsumeMouseWheel: true,
        },
        renderLineHighlight: "line",
        fontFamily:
            getComputedStyle(document.documentElement)
                .getPropertyValue("--vscode-editor-font-family")
                .trim() || "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        fontSize: readEditorFontSize(),
        lineHeight: 0,
        allowVariableLineHeights: !largeDocument,
        padding: { top: 0, bottom: 48 },
        occurrencesHighlight: "off",
        selectionHighlight: false,
        renderWhitespace: "trailing",
        guides: { indentation: false, bracketPairs: false },
        stickyScroll: { enabled: false },
        codeLens: true,
        codeLensFontSize: 11,
        quickSuggestions: usesSkillMarkdown()
            ? { other: true, comments: false, strings: true }
            : "off",
        suggestOnTriggerCharacters: usesSkillMarkdown(),
        wordBasedSuggestions: "off",
        parameterHints: { enabled: false },
        hover: { enabled: "off" },
        links: false,
        contextmenu: false,
        unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false },
        bracketPairColorization: { enabled: false },
        matchBrackets: "never",
        renderValidationDecorations: "off",
        fixedOverflowWidgets: true,
        editContext: false,
    });
    model.updateOptions({
        bracketColorizationOptions: {
            enabled: false,
            independentColorPoolPerBracketType: false,
        },
    });

    let applyingHostUpdate = false;
    let scrollHold = 0;
    let refreshing = false;
    let refreshQueued = false;
    const presentation = new InlinePresentation(
        editor,
        options.documentUrl,
        {
            onToggleTask(from, to) {
                if (editor.getOption(monaco.editor.EditorOption.readOnly)) {
                    return;
                }
                const currentModel = editor.getModel();
                if (!currentModel) {
                    return;
                }
                const current = currentModel.getValue().slice(from, to);
                const next = toggledTaskMarker(current);
                if (next === current) {
                    return;
                }
                replace(from, to, next);
            },
            onReveal(offset) {
                revealOffset(offset);
            },
            onReplace(from, to, text) {
                replace(from, to, text);
            },
            onLink(href) {
                options.onLink?.(href);
            },
            onOpenMermaidPreview(openLine) {
                options.onOpenMermaidPreview?.(openLine);
            },
        },
        options.skillFrontMatter === true,
        options.listItemGap !== false,
    );
    const mermaidLens = bindMermaidCodeLens(model, (openLine) => {
        options.onOpenMermaidPreview?.(openLine);
    });

    const refresh = (): void => {
        if (refreshing) {
            refreshQueued = true;
            return;
        }
        refreshing = true;
        try {
            const currentModel = editor.getModel();
            if (currentModel && currentModel.getLineCount() <= fullPaintLineLimit) {
                const nextLanguage = languageFor(currentModel.getValue());
                if (currentModel.getLanguageId() !== nextLanguage) {
                    monaco.editor.setModelLanguage(currentModel, nextLanguage);
                    const suggestions = usesSkillMarkdown();
                    editor.updateOptions({
                        quickSuggestions: suggestions
                            ? { other: true, comments: false, strings: true }
                            : false,
                        suggestOnTriggerCharacters: suggestions,
                    });
                }
            }
            presentation.update();
        } finally {
            refreshing = false;
        }
        if (refreshQueued) {
            refreshQueued = false;
            refresh();
        }
    };

    const replace = (from: number, to: number, text: string): void => {
        const currentModel = editor.getModel();
        if (!currentModel) {
            return;
        }
        const start = currentModel.getPositionAt(from);
        const end = currentModel.getPositionAt(to);
        editor.executeEdits("inline-md", [
            {
                range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
                text,
            },
        ]);
    };

    const setCursor = (offset: number): void => {
        const currentModel = editor.getModel();
        if (!currentModel) {
            return;
        }
        const clamped = Math.max(0, Math.min(offset, currentModel.getValueLength()));
        const position = currentModel.getPositionAt(clamped);
        editor.setPosition(position);
        revealInParent(position, true);
    };

    const revealOffset = (offset: number): void => {
        presentation.prepareReveal(offset);
        setCursor(offset);
        editor.focus();
    };

    const placeScroll = (scrollTop: number): void => {
        const layout = editor.getLayoutInfo();
        const max = Math.max(0, editor.getScrollHeight() - layout.height);
        editor.setScrollTop(Math.min(scrollTop, max));
    };

    const revealInParent = (position: monaco.IPosition, center: boolean): void => {
        if (scrollHold !== 0 && !center) {
            return;
        }
        if (parent.clientHeight === 0) {
            return;
        }
        if (center) {
            editor.revealLineInCenter(position.lineNumber, monaco.editor.ScrollType.Immediate);
            return;
        }
        const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight);
        const lineTop = editor.getTopForPosition(position.lineNumber, position.column);
        const layout = editor.getLayoutInfo();
        const viewTop = editor.getScrollTop();
        const viewBottom = viewTop + layout.height;
        const margin = lineHeight;
        if (lineTop < viewTop + margin) {
            editor.setScrollTop(Math.max(0, lineTop - margin));
        } else if (lineTop + lineHeight > viewBottom - margin) {
            editor.setScrollTop(lineTop + lineHeight - layout.height + margin);
        }
    };

    if (options.onHistory) {
        historyBindings(editor, options.onHistory);
    }
    const removeKeybindings = installInlineKeybindings(editor, column);
    const stopOnHiddenLine = (event: KeyboardEvent): void => {
        if (
            event.defaultPrevented ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.isComposing
        ) {
            return;
        }
        const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        if (direction === 0) {
            return;
        }
        const currentModel = editor.getModel();
        const selection = editor.getSelection();
        if (!currentModel || !selection || (!event.shiftKey && !selection.isEmpty())) {
            return;
        }
        const position = selection.getPosition();
        const here = editor.getTopForPosition(position.lineNumber, position.column);
        if (direction > 0) {
            const endTop = editor.getTopForPosition(
                position.lineNumber,
                currentModel.getLineMaxColumn(position.lineNumber),
            );
            if (here + 1 < endTop) {
                return;
            }
        } else if (here > editor.getTopForPosition(position.lineNumber, 1) + 1) {
            return;
        }
        const next = position.lineNumber + direction;
        if (next < 1 || next > currentModel.getLineCount() || !presentation.isHiddenLine(next)) {
            return;
        }
        const column = Math.min(position.column, currentModel.getLineMaxColumn(next));
        presentation.prepareReveal(currentModel.getOffsetAt({ lineNumber: next, column }));
        if (event.shiftKey) {
            editor.setSelection(
                new monaco.Selection(
                    selection.selectionStartLineNumber,
                    selection.selectionStartColumn,
                    next,
                    column,
                ),
            );
        } else {
            editor.setPosition({ lineNumber: next, column });
        }
        event.preventDefault();
        event.stopPropagation();
    };
    column.addEventListener("keydown", stopOnHiddenLine, true);

    const contentListener = editor.onDidChangeModelContent((event) => {
        refresh();
        if (applyingHostUpdate || !options.onEdit) {
            return;
        }
        const edits = event.changes.map((change) => ({
            start: change.rangeOffset,
            endExclusive: change.rangeOffset + change.rangeLength,
            text: change.text,
        }));
        edits.sort((left, right) => right.start - left.start);
        for (const edit of edits) {
            options.onEdit(edit);
        }
    });
    const cursorListener = editor.onDidChangeCursorSelection(() => {
        refresh();
    });
    const openRenderedLink = (event: MouseEvent): void => {
        if (event.button !== 0 || !options.onLink) {
            return;
        }
        const target = event.target;
        const element =
            target instanceof Element
                ? target
                : target instanceof Node
                  ? target.parentElement
                  : null;
        const link = element?.closest(".inline-md-link");
        if (!(link instanceof HTMLElement)) {
            return;
        }
        let href = link.dataset.href;
        if (!href) {
            const hit = editor.getTargetAtClientPoint(event.clientX, event.clientY);
            const currentModel = editor.getModel();
            const position = hit?.position;
            if (!position || !currentModel) {
                return;
            }
            href = linkHref(currentModel, currentModel.getOffsetAt(position));
        }
        if (!href) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const currentModel = editor.getModel();
        if (
            currentModel &&
            tryRevealHeadingFragment(href, currentModel.getValue(), options.documentUrl, revealLine)
        ) {
            return;
        }
        options.onLink(href);
    };
    editor.getDomNode()?.addEventListener("mousedown", openRenderedLink, true);
    const placeCaretBelowLastLine = (event: MouseEvent): void => {
        if (
            event.button !== 0 ||
            event.shiftKey ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey
        ) {
            return;
        }
        const target =
            event.target instanceof Element
                ? event.target
                : event.target instanceof Node
                  ? event.target.parentElement
                  : null;
        if (!(target instanceof Element) || !parent.contains(target)) {
            return;
        }
        if (
            target.closest(
                "a, button, input, textarea, .inline-md-link, .inline-md-task, .inline-md-image, .inline-md-image-fallback",
            )
        ) {
            return;
        }
        const currentModel = editor.getModel();
        if (!currentModel) {
            return;
        }
        const lineNumber = currentModel.getLineCount();
        const showsLastLine = editor
            .getVisibleRanges()
            .some(
                (range) => range.startLineNumber <= lineNumber && range.endLineNumber >= lineNumber,
            );
        if (!showsLastLine) {
            return;
        }
        // Monaco recycles `.view-line` nodes, so DOM order is not the visual order.
        let lastBottom = Number.NEGATIVE_INFINITY;
        for (const node of column.querySelectorAll(".view-line")) {
            if (!(node instanceof HTMLElement)) {
                continue;
            }
            const box = node.getBoundingClientRect();
            if (box.height < 1) {
                continue;
            }
            lastBottom = Math.max(lastBottom, box.bottom);
        }
        if (!Number.isFinite(lastBottom) || event.clientY <= lastBottom) {
            return;
        }
        event.preventDefault();
        editor.focus();
        editor.setPosition({ lineNumber, column: currentModel.getLineMaxColumn(lineNumber) });
    };
    parent.addEventListener("mousedown", placeCaretBelowLastLine);
    const selectTripleClickedLine = (event: MouseEvent): void => {
        if (
            event.button !== 0 ||
            event.detail !== 3 ||
            event.shiftKey ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey
        ) {
            return;
        }
        const position = editor.getTargetAtClientPoint(event.clientX, event.clientY)?.position;
        if (!position) {
            return;
        }
        const lineCount = model.getLineCount();
        let endLine = position.lineNumber + 1;
        let endColumn = 1;
        if (endLine > lineCount) {
            endLine = lineCount;
            endColumn = model.getLineMaxColumn(endLine);
        }
        event.preventDefault();
        event.stopPropagation();
        editor.focus();
        editor.setSelection(new monaco.Selection(position.lineNumber, 1, endLine, endColumn));
    };
    column.addEventListener("mousedown", selectTripleClickedLine, true);
    let selectionClick: { x: number; y: number; lineNumber: number; column: number } | undefined;
    const mouseListener = editor.onMouseDown((event) => {
        selectionClick = undefined;
        const down = event.event;
        const selection = editor.getSelection();
        const position = event.target.position;
        const onText =
            event.target.type === monaco.editor.MouseTargetType.CONTENT_TEXT ||
            event.target.type === monaco.editor.MouseTargetType.CONTENT_EMPTY;
        if (
            down.leftButton &&
            down.detail === 1 &&
            !down.shiftKey &&
            !down.altKey &&
            !down.ctrlKey &&
            !down.metaKey &&
            onText &&
            selection &&
            position &&
            !selection.isEmpty() &&
            selection.containsPosition(position)
        ) {
            selectionClick = {
                x: down.browserEvent.clientX,
                y: down.browserEvent.clientY,
                lineNumber: position.lineNumber,
                column: position.column,
            };
        }
        const element = event.target.element;
        if (element instanceof Element) {
            const image = element.closest(".inline-md-image, .inline-md-image-fallback");
            if (image instanceof HTMLElement) {
                const from = Number(image.dataset.from);
                if (Number.isFinite(from)) {
                    event.event.preventDefault();
                    event.event.stopPropagation();
                    revealOffset(from + 2);
                }
            }
        }
    });
    const mouseUpListener = editor.onMouseUp((event) => {
        const armed = selectionClick;
        selectionClick = undefined;
        if (!armed || event.event.detail !== 1) {
            return;
        }
        const dx = event.event.browserEvent.clientX - armed.x;
        const dy = event.event.browserEvent.clientY - armed.y;
        if (dx * dx + dy * dy > 16) {
            return;
        }
        const selection = editor.getSelection();
        if (!selection || selection.isEmpty() || !selection.containsPosition(armed)) {
            return;
        }
        editor.setPosition({ lineNumber: armed.lineNumber, column: armed.column });
    });

    let fitting = false;
    let fitFrame = 0;
    const fitNow = (): void => {
        if (isDragSelecting() || fitting || parent.clientWidth === 0 || parent.clientHeight === 0) {
            return;
        }
        fitting = true;
        try {
            const style = getComputedStyle(column);
            const pad =
                (Number.parseFloat(style.paddingLeft) || 0) +
                (Number.parseFloat(style.paddingRight) || 0);
            const width = Math.max(0, column.clientWidth - pad);
            const viewHeight = Math.max(1, parent.clientHeight);
            const info = editor.getLayoutInfo();
            const heightMatches = column.style.height === `${viewHeight}px`;
            if (
                Math.abs(info.width - width) > 1 ||
                Math.abs(info.height - viewHeight) > 1 ||
                !heightMatches
            ) {
                if (!heightMatches) {
                    column.style.height = `${viewHeight}px`;
                }
                editor.layout({ width, height: viewHeight });
                presentation.relayoutTables();
            }
        } finally {
            fitting = false;
        }
    };
    const fitContent = (): void => {
        if (fitFrame !== 0) {
            return;
        }
        fitFrame = requestAnimationFrame(() => {
            fitFrame = 0;
            fitNow();
        });
    };
    const revealEditor = (): void => {
        if (bootComplete || revealInFlight) {
            return;
        }
        revealInFlight = true;
        revealFrame = requestAnimationFrame(() => {
            revealFrame = 0;
            fitNow();
            const complete = (): void => {
                const settleAndReveal = (): void => {
                    if (bootComplete) {
                        return;
                    }
                    if (parent.clientWidth === 0 || parent.clientHeight === 0) {
                        requestAnimationFrame(settleAndReveal);
                        return;
                    }
                    fitNow();
                    refresh();
                    requestAnimationFrame(() => {
                        fitNow();
                        refresh();
                        requestAnimationFrame(() => {
                            fitNow();
                            presentation.relayoutTables();
                            if (bootComplete) {
                                return;
                            }
                            finishBoot();
                            options.onReady?.();
                        });
                    });
                };
                settleAndReveal();
            };
            const fontsReady = document.fonts?.ready.then(() => undefined) ?? Promise.resolve();
            const stylesReady = options.deferRevealUntil ?? Promise.resolve();
            void Promise.all([stylesReady, fontsReady]).then(complete, complete);
        });
    };
    const scheduleInitialReveal = (): void => {
        revealEditor();
    };
    const placeFindWidget = (): void => {
        const rootRect = parent.getBoundingClientRect();
        const columnRect = column.getBoundingClientRect();
        parent.style.setProperty("--ib-find-top", `${rootRect.top}px`);
        parent.style.setProperty(
            "--ib-find-right",
            `${Math.max(0, window.innerWidth - columnRect.right)}px`,
        );
    };
    const findController = editor.getContribution("editor.contrib.findController") as {
        getState(): { onFindReplaceStateChange(listener: () => void): monaco.IDisposable };
    } | null;
    const findVisibilityListener = findController?.getState().onFindReplaceStateChange(() => {
        placeFindWidget();
    });
    const contentSizeListener = editor.onDidContentSizeChange(fitContent);
    const cursorRevealListener = editor.onDidChangeCursorPosition((event) => {
        revealInParent(event.position, false);
    });
    window.addEventListener("resize", placeFindWidget, { passive: true });
    let largeDocumentFit: ReturnType<typeof createLargeDocumentFit>;
    const resizeObserver = new ResizeObserver(() => {
        if (parent.clientWidth === 0 || parent.clientHeight === 0) {
            return;
        }
        placeFindWidget();
        largeDocumentFit.onResize();
    });
    largeDocumentFit = createLargeDocumentFit(
        () => (editor.getModel()?.getLineCount() ?? 0) > fullPaintLineLimit,
        fitContent,
        fitNow,
    );
    resizeObserver.observe(parent);
    resizeObserver.observe(column);

    beginTwoPhaseOpen({
        fitNow,
        reveal: scheduleInitialReveal,
        refresh,
        fitContent,
    });
    placeFindWidget();

    const diffDecorations = editor.createDecorationsCollection();
    let diffZoneIds: string[] = [];
    let reportScroll = true;
    let visibleFrame = 0;
    const topVisibleLine = (): number => {
        const current = editor.getModel();
        if (!current) {
            return 1;
        }
        const top = editor.getScrollTop();
        const count = current.getLineCount();
        let low = 1;
        let high = count;
        while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (editor.getTopForLineNumber(mid) <= top + 1) {
                low = mid;
            } else {
                high = mid - 1;
            }
        }
        return low;
    };
    const reportVisibleLine = (): void => {
        if (!options.onVisibleLine || !reportScroll || visibleFrame !== 0) {
            return;
        }
        visibleFrame = requestAnimationFrame(() => {
            visibleFrame = 0;
            if (!options.onVisibleLine || !reportScroll) {
                return;
            }
            options.onVisibleLine(topVisibleLine() - 1);
        });
    };
    const clearDiffZones = (): void => {
        const ids = diffZoneIds;
        diffZoneIds = [];
        if (ids.length === 0) {
            return;
        }
        editor.changeViewZones((accessor) => {
            for (const id of ids) {
                accessor.removeZone(id);
            }
        });
    };
    const setDiff = (diff: DiffPaint | undefined): void => {
        clearDiffZones();
        const current = editor.getModel();
        const lineCount = current?.getLineCount() ?? 0;
        if (!diff) {
            logDiff("editor.setDiff.clear", { lineCount });
            diffDecorations.clear();
            fitContent();
            return;
        }
        const lineClass =
            diff.kind === "added" ? "inline-md-diff-added" : "inline-md-diff-removed-line";
        const charClass =
            diff.kind === "added" ? "inline-md-diff-char-added" : "inline-md-diff-char-removed";
        const overviewColor = diff.kind === "added" ? "#9BB95599" : "#FF000099";
        let skippedLines = 0;
        let wholeLineDecorations = 0;
        let innerDecorations = 0;
        let skippedInner = 0;
        const decorationBatch = [
            ...diff.lines.flatMap((line) => {
                const lineNumber = line + 1;
                if (lineNumber < 1 || lineNumber > lineCount) {
                    skippedLines += 1;
                    return [];
                }
                wholeLineDecorations += 1;
                return [
                    {
                        range: new monaco.Range(lineNumber, 1, lineNumber, 1),
                        options: {
                            isWholeLine: true,
                            className: lineClass,
                            zIndex: 1,
                            overviewRuler: {
                                color: overviewColor,
                                position: monaco.editor.OverviewRulerLane.Full,
                            },
                        },
                    },
                ];
            }),
            ...diff.inner.flatMap((span) => {
                const lineNumber = span.line + 1;
                if (
                    !current ||
                    lineNumber < 1 ||
                    lineNumber > lineCount ||
                    span.endColumn <= span.startColumn
                ) {
                    skippedInner += 1;
                    return [];
                }
                const maxColumn = current.getLineMaxColumn(lineNumber);
                const start = Math.max(1, Math.min(span.startColumn + 1, maxColumn));
                const end = Math.max(start, Math.min(span.endColumn + 1, maxColumn));
                innerDecorations += 1;
                return [
                    {
                        range: new monaco.Range(lineNumber, start, lineNumber, end),
                        options: { className: charClass, zIndex: 1 },
                    },
                ];
            }),
        ];
        diffDecorations.set(decorationBatch);
        logDiff("editor.setDiff.apply", {
            lineCount,
            ...diffPaintSummary(diff),
            wholeLineDecorations,
            innerDecorations,
            skippedLines,
            skippedInner,
            decorationCount: decorationBatch.length,
            removedZoneCount: diff.removedBlocks.length,
        });
        editor.changeViewZones((accessor) => {
            for (const block of diff.removedBlocks) {
                const node = document.createElement("div");
                node.className = "inline-md-diff-removed";
                node.textContent = block.text;
                diffZoneIds.push(
                    accessor.addZone({
                        afterLineNumber: Math.max(0, Math.min(block.beforeLine, lineCount)),
                        heightInLines: Math.max(1, block.text.split("\n").length),
                        domNode: node,
                        suppressMouseDown: true,
                    }),
                );
            }
        });
        fitContent();
        requestAnimationFrame(() => {
            const root = parent.querySelector(".inline-md-root") ?? parent;
            const cdr = root.querySelectorAll(
                ".cdr.inline-md-diff-added, .cdr.inline-md-diff-removed-line, .cdr.inline-md-diff-char-added, .cdr.inline-md-diff-char-removed",
            );
            logDiff("editor.setDiff.dom", {
                cdrCount: cdr.length,
                removedZoneNodes: root.querySelectorAll(".inline-md-diff-removed").length,
            });
        });
    };
    const revealLine = (line: number): void => {
        const current = editor.getModel();
        if (!current) {
            return;
        }
        const lineNumber = Math.max(1, Math.min(current.getLineCount(), Math.floor(line) + 1));
        const top = editor.getTopForLineNumber(lineNumber);
        reportScroll = false;
        editor.setScrollTop(top);
        requestAnimationFrame(() => {
            reportScroll = true;
        });
    };
    const diffScrollListener = editor.onDidScrollChange(reportVisibleLine);
    if (options.diff) {
        setDiff(options.diff);
    }

    if (options.text.length === 0 && options.readOnly !== true) {
        queueMicrotask(() => {
            revealOffset(0);
        });
    }

    function holdListGapSelection(point: { clientX: number; clientY: number }): void {
        const model = editor.getModel();
        const selection = editor.getSelection();
        if (!model || !selection || selection.isEmpty()) {
            return;
        }
        const zones = [...parent.querySelectorAll<HTMLElement>(`.${listGapAfterClass}`)].flatMap(
            (zone) => {
                const rect = zone.getBoundingClientRect();
                if (rect.height < 1) {
                    return [];
                }
                return [{ top: rect.top, bottom: rect.bottom }];
            },
        );
        if (zones.length === 0) {
            return;
        }
        const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight);
        const next = selectionEndBesideListGap({
            pointerY: point.clientY,
            sampleOffset: lineHeight / 2,
            zones,
            anchorLine: selection.selectionStartLineNumber,
            probe: (clientY) => {
                const hit = editor.getTargetAtClientPoint(point.clientX, clientY);
                const position = hit?.position;
                if (!position) {
                    return null;
                }
                return { lineNumber: position.lineNumber, column: position.column };
            },
        });
        if (
            !next ||
            (selection.positionLineNumber === next.lineNumber &&
                selection.positionColumn === next.column)
        ) {
            return;
        }
        editor.setSelection(
            new monaco.Selection(
                selection.selectionStartLineNumber,
                selection.selectionStartColumn,
                next.lineNumber,
                next.column,
            ),
        );
    }

    return {
        destroy() {
            unbindDragSelection();
            diffScrollListener.dispose();
            if (visibleFrame !== 0) {
                cancelAnimationFrame(visibleFrame);
            }
            clearDiffZones();
            largeDocumentFit.dispose();
            resizeObserver.disconnect();
            if (fitFrame !== 0) {
                cancelAnimationFrame(fitFrame);
            }
            if (revealFrame !== 0) {
                cancelAnimationFrame(revealFrame);
                revealFrame = 0;
            }
            window.removeEventListener("resize", placeFindWidget);
            findVisibilityListener?.dispose();
            contentSizeListener.dispose();
            cursorRevealListener.dispose();
            removeKeybindings();
            column.removeEventListener("keydown", stopOnHiddenLine, true);
            contentListener.dispose();
            cursorListener.dispose();
            mouseListener.dispose();
            mouseUpListener.dispose();
            editor.getDomNode()?.removeEventListener("mousedown", openRenderedLink, true);
            parent.removeEventListener("mousedown", placeCaretBelowLastLine);
            column.removeEventListener("mousedown", selectTripleClickedLine, true);
            mermaidLens.dispose();
            presentation.dispose();
            editor.dispose();
            model.dispose();
            column.remove();
            if (!hadRoot) {
                parent.classList.remove("inline-md-root");
            }
            finishBoot();
        },
        revealEditor,
        setDocument(text: string) {
            const current = model.getValue();
            if (current === text) {
                return;
            }
            if (exceedsPaintLineLimit(text)) {
                editor.updateOptions({
                    wrappingStrategy: "simple",
                    allowVariableLineHeights: false,
                    stopRenderingLineAfter: largeDocStopRenderingLineAfter,
                });
            }
            const selection = editor.getSelection();
            const anchor = selection ? model.getOffsetAt(selection.getSelectionStart()) : 0;
            const head = selection ? model.getOffsetAt(selection.getPosition()) : 0;
            const scrollTop = editor.getScrollTop();
            const hold = ++scrollHold;
            const restoreScroll = (): void => {
                if (scrollHold !== hold) {
                    return;
                }
                placeScroll(scrollTop);
            };
            applyingHostUpdate = true;
            try {
                model.setEOL(endOfLine(text));
                const next = documentReplaceKind(current, text);
                if (next.kind === "append") {
                    const at = model.getPositionAt(current.length);
                    model.pushEditOperations(
                        [],
                        [
                            {
                                range: monaco.Range.fromPositions(at, at),
                                text: next.suffix,
                                forceMoveMarkers: true,
                            },
                        ],
                        () => null,
                    );
                } else {
                    model.setValue(text);
                }
                const length = text.length;
                const start = model.getPositionAt(Math.max(0, Math.min(anchor, length)));
                const end = model.getPositionAt(Math.max(0, Math.min(head, length)));
                editor.setSelection(monaco.Selection.fromPositions(start, end));
            } finally {
                applyingHostUpdate = false;
                fitNow();
                restoreScroll();
                requestAnimationFrame(() => {
                    fitNow();
                    restoreScroll();
                    requestAnimationFrame(() => {
                        fitNow();
                        restoreScroll();
                        if (scrollHold === hold) {
                            scrollHold = 0;
                        }
                    });
                });
            }
        },
        getDocument() {
            return model.getValue();
        },
        focus() {
            editor.focus();
        },
        getCursor() {
            const currentModel = editor.getModel();
            const selection = editor.getSelection();
            if (!currentModel || !selection) {
                return 0;
            }
            return currentModel.getOffsetAt(selection.getPosition());
        },
        hasTextFocus() {
            return editor.hasTextFocus();
        },
        setCursor,
        select(from: number, to: number) {
            const currentModel = editor.getModel();
            if (!currentModel) {
                return;
            }
            const length = currentModel.getValueLength();
            const start = currentModel.getPositionAt(Math.max(0, Math.min(from, length)));
            const end = currentModel.getPositionAt(Math.max(0, Math.min(to, length)));
            editor.focus();
            editor.setSelection(monaco.Selection.fromPositions(start, end));
        },
        setDiff,
        setListItemGap(enabled: boolean) {
            presentation.setListItemGap(enabled);
        },
        revealLine,
    };
}
