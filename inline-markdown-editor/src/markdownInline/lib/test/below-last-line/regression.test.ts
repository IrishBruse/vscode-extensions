import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { openPlayground } from "../support/browser";
import type { Browser, Page } from "playwright-core";

const fixture = "test/below-last-line/fixtures/case-1.md";

interface BelowPoint {
    readonly endX: number;
    readonly endY: number;
    readonly belowX: number;
    readonly paddingY: number;
    readonly rootY: number;
}

async function belowPoint(page: Page): Promise<BelowPoint> {
    return page.evaluate(() => {
        const last = [...document.querySelectorAll("#editor .view-line")].at(-1);
        const column = document.querySelector(".inline-md-column");
        if (!(last instanceof HTMLElement) || !(column instanceof HTMLElement)) {
            return { endX: 0, endY: 0, belowX: 0, paddingY: 0, rootY: 0 };
        }
        const line = last.getBoundingClientRect();
        const box = column.getBoundingClientRect();
        return {
            endX: line.right - 12,
            endY: line.top + line.height / 2,
            belowX: line.left + 48,
            paddingY: line.bottom + 20,
            rootY: Math.min(box.bottom - 8, window.innerHeight - 8),
        };
    });
}

async function readCaret(
    page: Page,
): Promise<{ readonly offset: number; readonly focused: boolean }> {
    return page.evaluate(() => {
        const api = (
            window as unknown as {
                __inlineMarkdown: { getCursor(): number; hasTextFocus(): boolean };
            }
        ).__inlineMarkdown;
        return { offset: api.getCursor(), focused: api.hasTextFocus() };
    });
}

async function resetCaret(page: Page): Promise<void> {
    await page.evaluate(() => {
        const api = (window as unknown as { __inlineMarkdown: { setCursor(offset: number): void } })
            .__inlineMarkdown;
        api.setCursor(0);
    });
}

async function pointerCursor(page: Page, x: number, y: number): Promise<string> {
    await page.mouse.move(x, y);
    return page.evaluate(
        ({ x, y }) => {
            const hit = document.elementFromPoint(x, y);
            return hit ? getComputedStyle(hit).cursor : "";
        },
        { x, y },
    );
}

describe("click on a visible line in a long file", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground(fixture, "The note ends here.");
        browser = opened.browser;
        page = opened.page;
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("keeps the caret on the clicked line when Monaco reuses view-line nodes", async () => {
        const text = Array.from(
            { length: 80 },
            (_, index) => `Paragraph ${index + 1}. Stay on this line.`,
        ).join("\n");
        await page.evaluate((value) => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: {
                        setDocument(next: string): void;
                        revealLine(line: number): void;
                    };
                }
            ).__inlineMarkdown;
            api.setDocument(value);
        }, text);
        await page.waitForFunction(() => {
            const shown = (
                document.querySelector("#editor .view-lines")?.textContent ?? ""
            ).replaceAll("\u00a0", " ");
            return shown.includes("Paragraph 1");
        });
        await page.evaluate(
            () =>
                new Promise<void>((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => resolve());
                    });
                }),
        );
        const reveal = async (line: number, marker: string, minTop: number, maxTop: number) => {
            await page.evaluate((next) => {
                (
                    window as unknown as {
                        __inlineMarkdown: { revealLine(line: number): void };
                    }
                ).__inlineMarkdown.revealLine(next);
            }, line);
            await page.waitForFunction(
                ({ marker: text, minTop: low, maxTop: high }) => {
                    const content = document.querySelector("#editor .lines-content");
                    const top =
                        content instanceof HTMLElement
                            ? Number.parseFloat(content.style.top || "0")
                            : 0;
                    const shown = (
                        document.querySelector("#editor .view-lines")?.textContent ?? ""
                    ).replaceAll("\u00a0", " ");
                    return top >= low && top <= high && shown.includes(text);
                },
                { marker, minTop, maxTop },
            );
        };
        await reveal(40, "Paragraph 41", -800, -400);
        await reveal(8, "Paragraph 9", -200, -80);
        const target = await page.evaluate(() => {
            const nodes = [...document.querySelectorAll("#editor .view-line")];
            const lastDom = nodes.at(-1);
            const lastDomBottom = lastDom?.getBoundingClientRect().bottom ?? 0;
            const row = nodes
                .map((node) => ({
                    box: node.getBoundingClientRect(),
                    text: (node.textContent ?? "").replaceAll("\u00a0", " "),
                }))
                .find(
                    (entry) =>
                        entry.box.height > 8 &&
                        entry.box.top > lastDomBottom + 2 &&
                        entry.text.includes("Paragraph"),
                );
            if (!row) {
                return null;
            }
            return {
                x: row.box.left + 24,
                y: row.box.top + row.box.height / 2,
                text: row.text,
            };
        });
        expect(target).not.toBeNull();
        if (!target) {
            return;
        }
        const before = await page.evaluate(() => {
            const content = document.querySelector("#editor .lines-content");
            return content instanceof HTMLElement ? Number.parseFloat(content.style.top || "0") : 0;
        });
        await page.mouse.click(target.x, target.y);
        await page.evaluate(
            () =>
                new Promise<void>((resolve) => {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => resolve());
                    });
                }),
        );
        const after = await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: { getCursor(): number; getDocument(): string };
                }
            ).__inlineMarkdown;
            const content = document.querySelector("#editor .lines-content");
            const documentText = api.getDocument();
            const cursor = api.getCursor();
            const lineStart = documentText.lastIndexOf("\n", Math.max(0, cursor - 1)) + 1;
            const lineEnd = documentText.indexOf("\n", cursor);
            return {
                cursor,
                length: documentText.length,
                line: documentText.slice(lineStart, lineEnd < 0 ? documentText.length : lineEnd),
                scroll:
                    content instanceof HTMLElement
                        ? Number.parseFloat(content.style.top || "0")
                        : 0,
            };
        });
        expect(after.line).toBe(target.text);
        expect(after.cursor).toBeLessThan(after.length);
        expect(Math.abs(after.scroll - before)).toBeLessThan(80);
    });
});

describe("click below the last line", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground(fixture, "The note ends here.");
        browser = opened.browser;
        page = opened.page;
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("places the caret at the end of the last line and uses the text pointer", async () => {
        const point = await belowPoint(page);
        expect(point.endY).toBeGreaterThan(0);
        expect(point.paddingY).toBeGreaterThan(point.endY);
        expect(point.rootY).toBeGreaterThan(point.paddingY);

        await resetCaret(page);
        await page.mouse.click(point.endX, point.endY);
        const end = await readCaret(page);
        expect(end.offset).toBeGreaterThan(0);
        expect(end.focused).toBe(true);

        await resetCaret(page);
        await page.mouse.click(point.belowX, point.paddingY);
        expect(await readCaret(page)).toEqual(end);

        await resetCaret(page);
        await page.mouse.click(point.belowX, point.rootY);
        expect(await readCaret(page)).toEqual(end);

        expect(await pointerCursor(page, point.belowX, point.paddingY)).toBe("text");
        expect(await pointerCursor(page, point.belowX, point.rootY)).toBe("text");

        const width = page.viewportSize()?.width ?? 0;
        expect(width).toBeGreaterThan(0);
        expect(await pointerCursor(page, 8, point.endY)).toBe("default");
        expect(await pointerCursor(page, width - 8, point.endY)).toBe("default");
        expect(await pointerCursor(page, 8, point.rootY)).toBe("default");
        expect(await pointerCursor(page, width - 8, point.rootY)).toBe("default");
    });
});
