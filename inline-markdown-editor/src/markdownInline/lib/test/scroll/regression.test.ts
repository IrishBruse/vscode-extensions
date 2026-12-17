import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { openPlayground } from "../support/browser";
import type { Browser, Page } from "playwright-core";

const sample = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "fixtures", "case-1.md"),
    "utf8",
);

describe("scroll", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground("test/scroll/fixtures/case-1.md", "Scroll sample");
        browser = opened.browser;
        page = opened.page;
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("keeps the scroll position when the file changes", async () => {
        await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: {
                        getDocument(): string;
                        revealLine(line: number): void;
                    };
                }
            ).__inlineMarkdown;
            const lines = api.getDocument().split("\n").length;
            api.revealLine(Math.max(0, lines - 2));
        });
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => resolve(undefined));
                    });
                }),
        );
        const before = await page.evaluate(() => {
            const content = document.querySelector(".inline-md-root .lines-content");
            return content instanceof HTMLElement ? Number.parseFloat(content.style.top || "0") : 0;
        });
        expect(before).toBeLessThan(-200);
        const next = sample.replace(
            "The first paragraph stays at the top of the file.",
            "The first paragraph stays at the top of the file. Edited.",
        );
        await page.evaluate((text) => {
            (
                window as unknown as { __inlineMarkdown: { setDocument(value: string): void } }
            ).__inlineMarkdown.setDocument(text);
        }, next);
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => resolve(undefined));
                    });
                }),
        );
        const after = await page.evaluate(() => {
            const content = document.querySelector(".inline-md-root .lines-content");
            return content instanceof HTMLElement ? Number.parseFloat(content.style.top || "0") : 0;
        });
        expect(Math.abs(after - before)).toBeLessThan(8);
    });

    it("keeps a long document inside the visible page", async () => {
        const text = Array.from({ length: 2500 }, (_, index) => `Line ${index + 1}`).join("\n");
        await page.evaluate((value) => {
            (
                window as unknown as { __inlineMarkdown: { setDocument(next: string): void } }
            ).__inlineMarkdown.setDocument(value);
        }, text);
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => resolve(undefined));
                    });
                }),
        );
        const box = await page.evaluate(() => {
            const root = document.querySelector(".inline-md-root");
            const column = document.querySelector(".inline-md-column");
            const editor = document.querySelector(".inline-md-column .monaco-editor");
            if (
                !(root instanceof HTMLElement) ||
                !(column instanceof HTMLElement) ||
                !(editor instanceof HTMLElement)
            ) {
                return { root: 0, column: 0, editor: 0 };
            }
            return {
                root: root.clientHeight,
                column: column.clientHeight,
                editor: editor.clientHeight,
            };
        });
        expect(box.column).toBeGreaterThan(200);
        expect(box.column).toBeLessThanOrEqual(box.root + 2);
        expect(box.editor).toBeGreaterThan(200);
        expect(box.editor).toBeLessThanOrEqual(box.root + 2);
        const lastLine = "Line 2500";
        const lastLineOffset = text.lastIndexOf(lastLine);
        await page.evaluate((offset) => {
            (
                window as unknown as {
                    __inlineMarkdown: { setCursor(offset: number): void };
                }
            ).__inlineMarkdown.setCursor(offset);
        }, lastLineOffset);
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => resolve(undefined));
                    });
                }),
        );
        const visibleLastLine = await page.evaluate((line) => {
            const root = document.querySelector(".inline-md-root");
            if (!(root instanceof HTMLElement)) {
                return false;
            }
            const rect = root.getBoundingClientRect();
            const lines = root.querySelectorAll(".view-line");
            for (const node of lines) {
                if (!(node instanceof HTMLElement)) {
                    continue;
                }
                const text = (node.textContent ?? "").replaceAll("\u00a0", " ");
                if (!text.includes(line)) {
                    continue;
                }
                const lineRect = node.getBoundingClientRect();
                if (lineRect.bottom >= rect.top && lineRect.top <= rect.bottom) {
                    return true;
                }
            }
            return false;
        }, lastLine);
        expect(visibleLastLine).toBe(true);
    });

    it("keeps formatted tables inside the page on a long document", async () => {
        const tableRows = Array.from(
            { length: 12 },
            (_, index) => `| cell ${index} a | cell ${index} b |`,
        );
        const table = ["| Col A | Col B |", "| --- | --- |", ...tableRows].join("\n");
        const prefix = Array.from({ length: 2400 }, (_, index) => `Line ${index + 1}`).join("\n");
        const gap = Array.from({ length: 8 }, (_, index) => `Gap ${index + 1}`).join("\n");
        const text = `${prefix}\n${gap}\n${table}\n`;
        const cursorOffset = text.indexOf("\nGap 1\n") + 1;

        await page.evaluate((value) => {
            (
                window as unknown as { __inlineMarkdown: { setDocument(next: string): void } }
            ).__inlineMarkdown.setDocument(value);
        }, text);
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                            requestAnimationFrame(() => resolve(undefined));
                        });
                    });
                }),
        );
        await page.evaluate((offset) => {
            (
                window as unknown as {
                    __inlineMarkdown: { setCursor(offset: number): void };
                }
            ).__inlineMarkdown.setCursor(offset);
        }, cursorOffset);
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    setTimeout(resolve, 250);
                }),
        );

        const result = await page.evaluate(() => {
            const root = document.querySelector(".inline-md-root");
            const column = document.querySelector(".inline-md-column");
            const scrollbar = root?.querySelector(
                ".monaco-scrollable-element > .scrollbar.vertical",
            );
            if (!(root instanceof HTMLElement) || !(column instanceof HTMLElement)) {
                return {
                    columnHeight: 0,
                    rootClientHeight: 0,
                    rootScrollHeight: 0,
                    scrollbarVisible: false,
                    tableCellInView: false,
                    rawSeparatorVisible: false,
                };
            }
            const rootRect = root.getBoundingClientRect();
            let tableCellInView = false;
            for (const cell of root.querySelectorAll(".inline-md-table td, .inline-md-table th")) {
                if (!(cell instanceof HTMLElement)) {
                    continue;
                }
                const rect = cell.getBoundingClientRect();
                if (rect.bottom >= rootRect.top && rect.top <= rootRect.bottom) {
                    tableCellInView = true;
                    break;
                }
            }
            const barVisible =
                scrollbar instanceof HTMLElement &&
                getComputedStyle(scrollbar).display !== "none" &&
                scrollbar.getBoundingClientRect().width > 2;
            return {
                columnHeight: column.clientHeight,
                rootClientHeight: root.clientHeight,
                rootScrollHeight: root.scrollHeight,
                scrollbarVisible: barVisible,
                tableCellInView,
            };
        });

        expect(result.columnHeight).toBeGreaterThan(200);
        expect(result.columnHeight).toBeLessThanOrEqual(result.rootClientHeight + 2);
        expect(result.rootScrollHeight).toBeLessThanOrEqual(result.rootClientHeight + 2);
        expect(result.scrollbarVisible).toBe(true);
        expect(result.tableCellInView).toBe(true);
    });

    it("shows the Monaco vertical scrollbar for a long document", async () => {
        const text = Array.from({ length: 2500 }, (_, index) => `Line ${index + 1}`).join("\n");
        await page.evaluate((value) => {
            (
                window as unknown as { __inlineMarkdown: { setDocument(next: string): void } }
            ).__inlineMarkdown.setDocument(value);
        }, text);
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => resolve(undefined));
                    });
                }),
        );

        const place = await page.evaluate(() => {
            const root = document.querySelector(".inline-md-root");
            const editor = root?.querySelector(".monaco-editor");
            if (!(root instanceof HTMLElement) || !(editor instanceof HTMLElement)) {
                return { rightGap: -1, monacoDisplay: "missing", linesTop: "" };
            }
            const bar = root.querySelector(".monaco-scrollable-element > .scrollbar.vertical");
            const slider = bar?.querySelector(".slider");
            const style = bar instanceof HTMLElement ? getComputedStyle(bar) : undefined;
            const sliderStyle =
                slider instanceof HTMLElement ? getComputedStyle(slider) : undefined;
            const barRect = bar instanceof HTMLElement ? bar.getBoundingClientRect() : undefined;
            const visible =
                bar instanceof HTMLElement &&
                style !== undefined &&
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                Number.parseFloat(style.opacity || "0") > 0.5 &&
                barRect !== undefined &&
                barRect.width > 2 &&
                barRect.height > 20;
            const editorRight = editor.getBoundingClientRect().right;
            const barRight = visible && barRect !== undefined ? barRect.right : editorRight;
            (
                window as unknown as {
                    __inlineMarkdown: { revealLine(line: number): void };
                }
            ).__inlineMarkdown.revealLine(120);
            const lines = root.querySelector(".lines-content");
            return {
                rightGap: editorRight - barRight,
                monacoDisplay: style?.display ?? "missing",
                barOpacity: style?.opacity ?? "0",
                sliderBackground: sliderStyle?.backgroundColor ?? "",
                linesTop: lines instanceof HTMLElement ? lines.style.top : "",
            };
        });
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => resolve(undefined));
                }),
        );
        const linesTop = await page.evaluate(() => {
            const lines = document.querySelector(".inline-md-root .lines-content");
            return lines instanceof HTMLElement ? lines.style.top : "";
        });

        expect(place.monacoDisplay).not.toBe("none");
        expect(place.monacoDisplay).not.toBe("missing");
        expect(Number.parseFloat(place.barOpacity ?? "0")).toBeGreaterThan(0.5);
        expect(place.sliderBackground).not.toBe("");
        expect(place.sliderBackground).not.toBe("rgba(0, 0, 0, 0)");
        expect(place.sliderBackground).not.toBe("transparent");
        expect(place.rightGap).toBeLessThanOrEqual(2);
        const top = Number.parseFloat(linesTop === "" ? place.linesTop : linesTop);
        expect(top).toBeLessThan(-100);
    });
});
