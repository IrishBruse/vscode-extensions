import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { expectLineRangeShot, openPlayground } from "../../../test/support/browser";
import type { Browser, Page } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = "markdown/table/test/fixtures/case-1.md";

describe("table layout", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground(fixture, "Keep the caret");
        browser = opened.browser;
        page = opened.page;
        await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: { getDocument(): string; setCursor(offset: number): void };
                }
            ).__inlineMarkdown;
            const source = api.getDocument();
            api.setCursor(source.length);
        });
        await page.waitForFunction(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const line = [...document.querySelectorAll("#editor .view-line")].find((entry) =>
                fold(entry.textContent).includes("Tables:"),
            );
            const heading = fold(
                line instanceof HTMLElement ? line.innerText : (line?.textContent ?? null),
            );
            return (
                document.querySelectorAll(".inline-md-table table").length >= 3 &&
                heading.includes("Tables:") &&
                !heading.includes("##")
            );
        });
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("matches the saved picture of the formatted tables", async () => {
        const clip = await expectLineRangeShot(page, join(here, "screenshots", "tables.png"), {
            from: "Tables:",
            to: "Plain text",
        });
        expect(clip.width).toBeLessThan(700);
    });

    it("covers each source line and keeps its line number", async () => {
        await page.waitForFunction(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const line = [...document.querySelectorAll("#editor .view-line")].find((entry) =>
                fold(entry.textContent).includes("Apple"),
            );
            const box = line?.getBoundingClientRect();
            if (!box || box.height <= 8) {
                return false;
            }
            const hit = document.elementFromPoint(box.left + 28, box.top + box.height / 2);
            return (hit?.closest(".inline-md-table") ?? null) !== null;
        });
        const report = await page.evaluate(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const lines = [...document.querySelectorAll("#editor .view-line")];
            const line = (needle: string) =>
                lines.find((entry) => fold(entry.textContent).includes(needle));
            const apple = line("Apple");
            const plain = line("Keep the caret");
            const appleBox = apple?.getBoundingClientRect();
            const hit =
                appleBox && appleBox.height > 0
                    ? document.elementFromPoint(
                          appleBox.left + 28,
                          appleBox.top + appleBox.height / 2,
                      )
                    : null;
            const numbers = [...document.querySelectorAll("#editor .line-numbers")].map((entry) =>
                entry.getBoundingClientRect(),
            );
            const covered = ["Fruit", "---", "Apple", "Pear"].map((needle) => {
                const box = line(needle)?.getBoundingClientRect();
                const numbered = box
                    ? numbers.some(
                          (entry) =>
                              entry.bottom > box.top + 1 &&
                              entry.top < box.bottom - 1 &&
                              entry.height > 0,
                      )
                    : false;
                return { needle, height: box?.height ?? 0, numbered };
            });
            const rule = document.querySelector(".inline-md-table-rule td");
            const ruleStyle = rule instanceof HTMLElement ? getComputedStyle(rule) : null;
            const bodyCell = document.querySelector(
                ".inline-md-table tbody tr:not(.inline-md-table-rule) td",
            );
            const bodyStyle = bodyCell instanceof HTMLElement ? getComputedStyle(bodyCell) : null;
            const bodyRow = bodyCell?.closest("tr");
            return {
                appleHeight: appleBox?.height ?? 0,
                plainHeight: plain?.getBoundingClientRect().height ?? 0,
                bodyRowHeight: bodyRow?.getBoundingClientRect().height ?? 0,
                inZone: document.querySelector(".inline-md-table[monaco-view-zone]") !== null,
                hitTable: (hit?.closest(".inline-md-table") ?? null) !== null,
                covered,
                ruleBorder: Number.parseFloat(ruleStyle?.borderTopWidth ?? "0"),
                rulePosition: ruleStyle?.backgroundPosition ?? "",
                ruleSize: ruleStyle?.backgroundSize ?? "",
                bodyLeft: Number.parseFloat(bodyStyle?.borderLeftWidth ?? "0"),
                bodyBottom: Number.parseFloat(bodyStyle?.borderBottomWidth ?? "0"),
                bodyRulePosition: bodyStyle?.backgroundPosition ?? "",
                bodyRuleSize: bodyStyle?.backgroundSize ?? "",
            };
        });
        expect(report.inZone).toBe(false);
        expect(report.appleHeight).toBeGreaterThan(8);
        expect(report.appleHeight).toBeCloseTo(report.plainHeight, 0);
        expect(report.bodyRowHeight).toBeCloseTo(report.plainHeight, 0);
        expect(report.hitTable).toBe(true);
        expect(report.covered).toEqual([
            { needle: "Fruit", height: expect.closeTo(report.plainHeight, 0), numbered: true },
            { needle: "---", height: expect.closeTo(report.plainHeight, 0), numbered: true },
            { needle: "Apple", height: expect.closeTo(report.plainHeight, 0), numbered: true },
            { needle: "Pear", height: expect.closeTo(report.plainHeight, 0), numbered: true },
        ]);
        expect(report.ruleBorder).toBe(0);
        expect(report.rulePosition).toBe("50% 50%");
        expect(report.ruleSize).toBe("100% 2px");
        expect(report.bodyLeft).toBeGreaterThan(0);
        expect(report.bodyBottom).toBe(0);
        expect(report.bodyRulePosition).toBe("50% 100%");
        expect(report.bodyRuleSize).toBe("100% 1px");
    });

    it("grows a wrapped cell and keeps the next line number on the next row", async () => {
        await page.setViewportSize({ width: 460, height: 700 });
        await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: {
                        setDocument(text: string): void;
                        setCursor(offset: number): void;
                    };
                }
            ).__inlineMarkdown;
            api.setDocument(
                [
                    "Keep the caret here while reading.",
                    "",
                    "| Name | Note |",
                    "| --- | --- |",
                    "| Short | one two three four five six seven eight nine ten eleven twelve thirteen fourteen |",
                    "| Next | row |",
                    "",
                ].join("\n"),
            );
            api.setCursor(0);
        });
        await page.waitForFunction(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const lines = [...document.querySelectorAll("#editor .view-line")];
            const box = (needle: string) =>
                lines
                    .find((entry) => fold(entry.textContent).includes(needle))
                    ?.getBoundingClientRect();
            const plain = box("Keep the caret");
            const wrapped = box("Short");
            const next = box("Next");
            if (!plain || !wrapped || !next) {
                return false;
            }
            return next.top > wrapped.top + plain.height + 4;
        });
        const report = await page.evaluate(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const lines = [...document.querySelectorAll("#editor .view-line")];
            const line = (needle: string) =>
                lines.find((entry) => fold(entry.textContent).includes(needle));
            const plain = line("Keep the caret")?.getBoundingClientRect();
            const wrapped = line("Short")?.getBoundingClientRect();
            const next = line("Next")?.getBoundingClientRect();
            const numbers = [...document.querySelectorAll("#editor .line-numbers")];
            const numberOn = (box: DOMRect | undefined) =>
                box
                    ? numbers
                          .filter((entry) => {
                              const bounds = entry.getBoundingClientRect();
                              return (
                                  bounds.height > 0 &&
                                  bounds.bottom > box.top + 1 &&
                                  bounds.top < box.bottom - 1
                              );
                          })
                          .map((entry) => (entry.textContent ?? "").trim())
                    : [];
            const note = document.querySelector(".inline-md-table td:last-child");
            return {
                plainHeight: plain?.height ?? 0,
                wrappedHeight: next && wrapped ? next.top - wrapped.top : 0,
                nextTop: next?.top ?? 0,
                wrappedBottom: wrapped?.bottom ?? 0,
                wrappedNumbers: numberOn(wrapped),
                nextNumbers: numberOn(next),
                noteWidth: note?.getBoundingClientRect().width ?? 0,
                noteScroll: note instanceof HTMLElement ? note.scrollHeight : 0,
                noteClient: note instanceof HTMLElement ? note.clientHeight : 0,
            };
        });
        expect(report.plainHeight).toBeGreaterThan(8);
        expect(report.wrappedHeight).toBeGreaterThan(report.plainHeight + 4);
        expect(report.nextTop).toBeGreaterThan(report.wrappedBottom - 1);
        expect(report.wrappedNumbers).toHaveLength(1);
        expect(report.nextNumbers).toHaveLength(1);
        expect(report.noteScroll).toBeLessThanOrEqual(report.noteClient + 1);
        expect(report.noteWidth).toBeGreaterThan(20);
    });

    it("keeps short words on one line and wraps the long column", async () => {
        await page.setViewportSize({ width: 780, height: 700 });
        await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: {
                        setDocument(text: string): void;
                        setCursor(offset: number): void;
                    };
                }
            ).__inlineMarkdown;
            api.setDocument(
                [
                    "Keep the caret here while reading.",
                    "",
                    "| Name | Role | On | Notes |",
                    "| :--- | :--- | :-: | :--- |",
                    "| Ada | Engineer | Yes | Long description that should wrap instead of stretching the column forever or forcing Role onto two lines |",
                    "| Grace | Architect | No | Another long cell |",
                    "",
                ].join("\n"),
            );
            api.setCursor(0);
        });
        await page.waitForFunction(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const line = [...document.querySelectorAll("#editor .view-line")].find((entry) =>
                fold(entry.textContent).includes("Ada"),
            );
            const height = line?.getBoundingClientRect().height ?? 0;
            return height > 8 && height < 300;
        });
        const report = await page.evaluate(() => {
            const textHeight = (needle: string) => {
                const cell = [...document.querySelectorAll(".inline-md-table td")].find((entry) =>
                    (entry.textContent ?? "").includes(needle),
                );
                if (!(cell instanceof HTMLElement)) {
                    return 0;
                }
                const range = document.createRange();
                range.selectNodeContents(cell);
                return range.getBoundingClientRect().height;
            };
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const ada = [...document.querySelectorAll("#editor .view-line")].find((entry) =>
                fold(entry.textContent).includes("Ada"),
            );
            const ruleNode = document.querySelector(".inline-md-table-rule");
            const rule = ruleNode?.getBoundingClientRect();
            const table = document.querySelector(".inline-md-table table")?.getBoundingClientRect();
            const end = document.querySelector(".inline-md-table-rule td:last-child");
            const endStyle = end instanceof HTMLElement ? getComputedStyle(end) : null;
            const ruleCell = document.querySelector(".inline-md-table-rule td");
            const ruleStyle = ruleCell instanceof HTMLElement ? getComputedStyle(ruleCell) : null;
            const lines = document.querySelector("#editor .view-lines")?.getBoundingClientRect();
            const endBox = end?.getBoundingClientRect();
            return {
                ada: ada?.getBoundingClientRect().height ?? 0,
                engineer: textHeight("Engineer"),
                role: textHeight("Architect"),
                notes: textHeight("Long description"),
                ruleWidth: rule?.width ?? 0,
                tableWidth: table?.width ?? 0,
                ruleBorder: Number.parseFloat(ruleStyle?.borderTopWidth ?? "0"),
                rulePosition: ruleStyle?.backgroundPosition ?? "",
                ruleSize: ruleStyle?.backgroundSize ?? "",
                rightBorder: Number.parseFloat(endStyle?.borderRightWidth ?? "0"),
                endRight: endBox?.right ?? 0,
                tableRight: table?.right ?? 0,
                linesRight: lines?.right ?? 0,
            };
        });
        expect(report.ada).toBeLessThan(300);
        expect(report.engineer).toBeGreaterThan(8);
        expect(report.engineer).toBeLessThan(report.notes);
        expect(report.role).toBeLessThan(report.notes);
        expect(report.notes).toBeGreaterThan(report.engineer + 4);
        expect(Math.abs(report.ruleWidth - report.tableWidth)).toBeLessThan(2);
        expect(report.ruleBorder).toBe(0);
        expect(report.rulePosition).toBe("50% 50%");
        expect(report.ruleSize).toBe("100% 2px");
        expect(report.rightBorder).toBeGreaterThanOrEqual(2);
        expect(Math.abs(report.endRight - report.tableRight)).toBeLessThan(1);
        expect(report.endRight).toBeLessThanOrEqual(report.linesRight);
    });

    it("keeps every column inside the editor when several columns are wide", async () => {
        await page.setViewportSize({ width: 720, height: 800 });
        await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: {
                        setDocument(text: string): void;
                        setCursor(offset: number): void;
                    };
                }
            ).__inlineMarkdown;
            api.setDocument(
                [
                    "Keep the caret here while reading.",
                    "",
                    "| Path | Cursor harness | Grok harness |",
                    "| --- | --- | --- |",
                    "| `.mdc` with `globs`, `alwaysApply` false | Body attaches when a matching file is in context. | Pointer only: the description, the globs, and the path. Globs are not matched against edited files. The model reads the file when the rule applies. |",
                    "| Plain `.md` in `.cursor/rules/` | Ignored. Use `AGENTS.md` for plain markdown. | Loaded whole, frontmatter included, when Cursor compatibility rules are on. |",
                    "",
                ].join("\n"),
            );
            api.setCursor(0);
        });
        await page.waitForFunction(() => {
            const cell = [...document.querySelectorAll(".inline-md-table td")].find((entry) =>
                (entry.textContent ?? "").includes("compatibility"),
            );
            const box = cell?.getBoundingClientRect();
            return (box?.height ?? 0) > 8 && (box?.width ?? 0) > 8;
        });
        const report = await page.evaluate(() => {
            const lines = document.querySelector("#editor .view-lines")?.getBoundingClientRect();
            const table = document.querySelector(".inline-md-table table")?.getBoundingClientRect();
            const wordBox = (needle: string) => {
                const cell = [
                    ...document.querySelectorAll(".inline-md-table th, .inline-md-table td"),
                ].find((entry) => (entry.textContent ?? "").includes(needle));
                if (!(cell instanceof HTMLElement)) {
                    return undefined;
                }
                const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
                let node = walker.nextNode();
                while (node) {
                    const value = node.textContent ?? "";
                    const index = value.indexOf(needle);
                    if (index >= 0) {
                        const range = document.createRange();
                        range.setStart(node, index);
                        range.setEnd(node, index + needle.length);
                        const rects = [...range.getClientRects()];
                        return {
                            parts: rects.length,
                            right: Math.max(...rects.map((rect) => rect.right)),
                        };
                    }
                    node = walker.nextNode();
                }
                return undefined;
            };
            const cells = [
                ...document.querySelectorAll(".inline-md-table th, .inline-md-table td"),
            ].map((cell) => {
                const box = cell.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(cell);
                const rects = [...range.getClientRects()];
                return {
                    right: box.right,
                    textRight: rects.reduce((edge, rect) => Math.max(edge, rect.right), 0),
                    scrollWidth: cell instanceof HTMLElement ? cell.scrollWidth : 0,
                    clientWidth: cell instanceof HTMLElement ? cell.clientWidth : 0,
                };
            });
            return {
                linesRight: lines?.right ?? 0,
                tableRight: table?.right ?? 0,
                cells,
                alwaysApply: wordBox("alwaysApply"),
                compatibility: wordBox("compatibility"),
            };
        });
        expect(report.tableRight).toBeLessThanOrEqual(report.linesRight + 1);
        expect(report.cells.length).toBeGreaterThan(0);
        for (const cell of report.cells) {
            expect(cell.right).toBeLessThanOrEqual(report.linesRight + 1);
            expect(cell.textRight).toBeLessThanOrEqual(cell.right + 1);
            expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth + 1);
        }
        expect(report.alwaysApply?.parts).toBe(1);
        expect(report.compatibility?.parts).toBe(1);
        expect(report.alwaysApply?.right ?? 0).toBeLessThanOrEqual(report.linesRight + 1);
        expect(report.compatibility?.right ?? 0).toBeLessThanOrEqual(report.linesRight + 1);
    });

    it("keeps a table wide after it scrolls into view without a click", async () => {
        await page.setViewportSize({ width: 900, height: 700 });
        await page.goto("http://127.0.0.1:5175/?fixture=table-columns.md&chrome=0", {
            waitUntil: "domcontentloaded",
        });
        await page.waitForFunction(() => {
            const booting = document
                .querySelector(".inline-md-root")
                ?.classList.contains("inline-md-booting");
            const text = (
                document.querySelector("#editor .view-lines")?.textContent ?? ""
            ).replaceAll("\u00a0", " ");
            return !booting && text.includes("Table column wrap");
        });
        await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: {
                        revealLine(line: number): void;
                        setCursor(offset: number): void;
                    };
                }
            ).__inlineMarkdown;
            api.setCursor(0);
            api.revealLine(33);
        });
        await page.waitForFunction(() => {
            const cell = [...document.querySelectorAll(".inline-md-table th")].find((entry) =>
                (entry.textContent ?? "").includes("Alignment"),
            );
            return (cell?.getBoundingClientRect().width ?? 0) > 40;
        });
        const report = await page.evaluate(() => {
            const frame = [...document.querySelectorAll(".inline-md-table")].find((entry) =>
                (entry.textContent ?? "").includes("Alignment"),
            );
            const table = frame?.querySelector("table");
            const header = [...(table?.querySelectorAll("th") ?? [])].find((entry) =>
                (entry.textContent ?? "").includes("Alignment"),
            );
            const lines = document.querySelector("#editor .view-lines")?.getBoundingClientRect();
            return {
                tableWidth: table?.getBoundingClientRect().width ?? 0,
                headerWidth: header?.getBoundingClientRect().width ?? 0,
                headerScroll: header instanceof HTMLElement ? header.scrollWidth : 0,
                headerClient: header instanceof HTMLElement ? header.clientWidth : 0,
                linesWidth: lines?.width ?? 0,
            };
        });
        expect(report.headerWidth).toBeGreaterThan(40);
        expect(report.headerScroll).toBeLessThanOrEqual(report.headerClient + 1);
        expect(report.tableWidth).toBeGreaterThan(report.linesWidth * 0.5);
        expect(report.tableWidth).toBeLessThanOrEqual(report.linesWidth + 1);
    });
});
