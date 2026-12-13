import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { LIST_ITEM_GAP_PX } from "../gap";
import { expectLineRangeShot, openPlayground } from "../../../test/support/browser";
import type { Browser, Page } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));

const source = [
    "- alpha bullet text that wraps onto the next view line so the continuation lines up with the text after the bullet and stays there when the editor gets narrower",
    "",
    "1. ordered item text that wraps onto the next view line so the continuation lines up after the number and stays there when the editor gets narrower",
    "",
    "    - nested bullet text that wraps onto the next view line so the continuation lines up after the nested bullet and stays there when the editor gets narrower",
    "",
    "Paragraph text that wraps onto the next view line and keeps the normal line height when the editor gets narrower.",
].join("\n");

interface WrapRow {
    readonly height: number;
    readonly top: number;
    readonly text: string;
    readonly numbered: boolean;
    readonly contentLeft: number | null;
}

async function readRows(page: Page): Promise<WrapRow[]> {
    return page.evaluate(() => {
        const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
        const numbers = [...document.querySelectorAll("#editor .line-numbers")];
        return [...document.querySelectorAll<HTMLElement>("#editor .view-line")].map((line) => {
            const box = line.getBoundingClientRect();
            const numbered = numbers.some((entry) => {
                return Math.abs(entry.getBoundingClientRect().top - box.top) <= 2;
            });
            const content = [...line.querySelectorAll("span")].find((span) => {
                const classes = span.className.split(" ");
                return (
                    classes.includes("mtk1") &&
                    !classes.includes("inline-md-list-mark") &&
                    !classes.includes("inline-md-hidden") &&
                    !classes.includes("inline-md-task-spacer") &&
                    fold(span.textContent).trim().length > 0
                );
            });
            return {
                height: box.height,
                top: box.top,
                text: fold(line.textContent),
                numbered,
                contentLeft: content?.getBoundingClientRect().left ?? null,
            };
        });
    });
}

function wrapRow(rows: readonly WrapRow[], needle: string): WrapRow | undefined {
    const index = rows.findIndex((entry) => entry.numbered && entry.text.includes(needle));
    return rows.slice(index + 1).find((entry) => !entry.numbered && entry.text.trim().length > 0);
}

function wrappedContentLeft(rows: readonly WrapRow[], needle: string): number {
    return wrapRow(rows, needle)?.contentLeft ?? Number.NaN;
}

function firstContentLeft(rows: readonly WrapRow[], needle: string): number {
    const row = rows.find((entry) => entry.numbered && entry.text.includes(needle));
    return row?.contentLeft ?? Number.NaN;
}

describe("wrapped list lines", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground(
            "markdown/list/bullet/test/fixtures/case-1.md",
            "Nested bullet",
        );
        browser = opened.browser;
        page = opened.page;
        await page.evaluate((value) => {
            window.__inlineMarkdown.setDocument(value);
            window.__inlineMarkdown.setCursor(value.length);
        }, source);
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => requestAnimationFrame(resolve));
                }),
        );
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("keeps wrapped text under the words and keeps the list gap after a resize", async () => {
        const before = await readRows(page);
        expect(firstContentLeft(before, "alpha")).toBeCloseTo(
            wrappedContentLeft(before, "alpha"),
            0,
        );
        expect(firstContentLeft(before, "ordered")).toBeCloseTo(
            wrappedContentLeft(before, "ordered"),
            0,
        );
        expect(firstContentLeft(before, "nested")).toBeCloseTo(
            wrappedContentLeft(before, "nested"),
            0,
        );

        const bullet = before.find((row) => row.text.includes("alpha"));
        const bulletWrap = wrapRow(before, "alpha");
        const paragraph = before.find((row) => row.text.includes("Paragraph"));
        expect(bullet?.height).toBe(paragraph?.height);
        expect(bulletWrap?.height).toBe(paragraph?.height);

        await page.setViewportSize({ width: 640, height: 700 });
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => requestAnimationFrame(resolve));
                }),
        );

        const after = await readRows(page);
        expect(firstContentLeft(after, "alpha")).toBeCloseTo(wrappedContentLeft(after, "alpha"), 0);
        expect(firstContentLeft(after, "ordered")).toBeCloseTo(
            wrappedContentLeft(after, "ordered"),
            0,
        );
        expect(firstContentLeft(after, "nested")).toBeCloseTo(
            wrappedContentLeft(after, "nested"),
            0,
        );

        const bulletAfter = after.find((row) => row.text.includes("alpha"));
        const bulletWrapAfter = wrapRow(after, "alpha");
        const paragraphAfter = after.find((row) => row.text.includes("Paragraph"));
        expect(bulletAfter?.height).toBe(paragraphAfter?.height);
        expect(bulletWrapAfter?.height).toBe(paragraphAfter?.height);
    });
});

describe("list item gap before focus", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground("markdown/list/test/fixtures/gap.md", "Alpha bullet");
        browser = opened.browser;
        page = opened.page;
        await page.evaluate(() => {
            const active = document.activeElement;
            if (active instanceof HTMLElement) {
                active.blur();
            }
        });
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => requestAnimationFrame(resolve));
                }),
        );
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("shows the gap before focus and keeps it after a resize", async () => {
        const focused = await page.evaluate(() => window.__inlineMarkdown.hasTextFocus());
        expect(focused).toBe(false);

        const before = await readRows(page);
        expectListGap(before);

        await expectLineRangeShot(page, join(here, "screenshots", "list-gap.png"), {
            from: "Alpha bullet",
            to: "Paragraph",
        });

        await page.setViewportSize({ width: 640, height: 700 });
        await page.evaluate(
            () =>
                new Promise((resolve) => {
                    requestAnimationFrame(() => requestAnimationFrame(resolve));
                }),
        );

        const stillBlurred = await page.evaluate(() => window.__inlineMarkdown.hasTextFocus());
        expect(stillBlurred).toBe(false);
        expectListGap(await readRows(page));
    });
});

function rowGap(rows: readonly WrapRow[], from: string, to: string): number {
    const start = rows.find((row) => row.text.includes(from));
    const end = rows.find((row) => row.text.includes(to));
    if (!start || !end) {
        return Number.NaN;
    }
    return end.top - (start.top + start.height);
}

function expectListGap(rows: readonly WrapRow[]): void {
    const paragraph = rows.find((row) => row.text.includes("Paragraph"));
    const alpha = rows.find((row) => row.numbered && row.text.includes("Alpha"));
    const beta = rows.find((row) => row.numbered && row.text.includes("Beta"));
    const gamma = rows.find((row) => row.numbered && row.text.includes("Gamma"));
    const gammaWrap = wrapRow(rows, "Gamma");
    expect(alpha?.height).toBe(paragraph?.height);
    expect(beta?.height).toBe(paragraph?.height);
    expect(gamma?.height).toBe(paragraph?.height);
    expect(gammaWrap?.height).toBe(paragraph?.height);
    const gap = rowGap(rows, "Alpha", "Beta");
    expect(gap).toBeGreaterThanOrEqual(LIST_ITEM_GAP_PX - 1);
    expect(gap).toBeLessThanOrEqual(LIST_ITEM_GAP_PX + 2);
    expect(rowGap(rows, "Gamma", "before the editor")).toBeLessThanOrEqual(1);
}

describe("list gap drag", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground("markdown/list/test/fixtures/gap.md", "Alpha bullet");
        browser = opened.browser;
        page = opened.page;
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("keeps the selection on the current item while the pointer crosses the gap", async () => {
        const path = await page.evaluate(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const lines = [...document.querySelectorAll<HTMLElement>("#editor .view-line")];
            const alpha = lines.find((line) => fold(line.textContent).includes("Alpha bullet"));
            const beta = lines.find((line) => fold(line.textContent).includes("Beta bullet"));
            const word = alpha
                ? [...alpha.querySelectorAll("span")].find((span) =>
                      fold(span.textContent).includes("Alpha"),
                  )
                : undefined;
            if (!alpha || !beta || !word) {
                return null;
            }
            const alphaBox = alpha.getBoundingClientRect();
            const betaBox = beta.getBoundingClientRect();
            const wordBox = word.getBoundingClientRect();
            return {
                startX: wordBox.left + 2,
                endX: Math.max(wordBox.left + 28, wordBox.right - 2),
                startY: alphaBox.top + alphaBox.height / 2,
                endY: betaBox.top + betaBox.height / 2,
            };
        });
        if (!path) {
            throw new Error("Alpha and Beta list rows are missing");
        }

        await page.evaluate(() => {
            const heights: number[] = [];
            const node = document.createElement("div");
            node.id = "list-gap-paint";
            node.hidden = true;
            document.body.append(node);
            const loop = (): void => {
                if (!node.isConnected) {
                    return;
                }
                let tallest = 0;
                for (const piece of document.querySelectorAll<HTMLElement>(".selected-text")) {
                    const height = piece.getBoundingClientRect().height;
                    if (height > tallest) {
                        tallest = height;
                    }
                }
                heights.push(Math.round(tallest));
                node.dataset.heights = heights.join(",");
                requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
        });

        await page.mouse.move(path.startX, path.startY);
        await page.mouse.down();
        const steps = 16;
        const samples: { inGap: boolean; onNextLine: boolean; joined: boolean }[] = [];
        for (let step = 1; step <= steps; step += 1) {
            const y = path.startY + ((path.endY - path.startY) * step) / steps;
            const x = path.startX + ((path.endX - path.startX) * step) / steps;
            await page.mouse.move(x, y);
            const sample = await page.evaluate((pointerY: number) => {
                const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
                const doc = window.__inlineMarkdown.getDocument();
                const beta = doc.indexOf("Beta bullet");
                const lineStart = doc.lastIndexOf("\n", beta) + 1;
                const cursor = window.__inlineMarkdown.getCursor();
                const zone = [
                    ...document.querySelectorAll<HTMLElement>(".inline-md-list-gap-after"),
                ]
                    .map((entry) => entry.getBoundingClientRect())
                    .find((rect) => pointerY >= rect.top && pointerY < rect.bottom);
                const alpha = [
                    ...document.querySelectorAll<HTMLElement>("#editor .view-line"),
                ].find((line) => fold(line.textContent).includes("Alpha bullet"));
                const alphaBox = alpha?.getBoundingClientRect();
                let joined = false;
                if (zone && alphaBox) {
                    for (const piece of document.querySelectorAll<HTMLElement>(".selected-text")) {
                        const rect = piece.getBoundingClientRect();
                        if (rect.width <= 12) {
                            continue;
                        }
                        const onAlpha =
                            rect.top < alphaBox.bottom - 0.5 && rect.bottom > alphaBox.top + 0.5;
                        if (onAlpha && rect.bottom >= zone.bottom - 1.5) {
                            joined = true;
                        }
                    }
                }
                return {
                    inGap: zone !== undefined,
                    onNextLine: cursor >= lineStart,
                    joined,
                };
            }, y);
            samples.push(sample);
        }
        await page.mouse.up();

        const painted = await page.evaluate(() => {
            const node = document.getElementById("list-gap-paint");
            const heights = (node?.dataset.heights ?? "")
                .split(",")
                .filter((entry) => entry.length > 0)
                .map((entry) => Number(entry));
            node?.remove();
            return heights;
        });

        const inGap = samples.filter((sample) => sample.inGap);
        expect(inGap.length).toBeGreaterThan(0);
        expect(inGap.every((sample) => !sample.onNextLine && sample.joined)).toBe(true);
        expect(samples.some((sample) => sample.onNextLine)).toBe(true);

        let dips = 0;
        for (let index = 2; index < painted.length; index += 1) {
            const before = painted[index - 2] ?? 0;
            const middle = painted[index - 1] ?? 0;
            const after = painted[index] ?? 0;
            if (before > 8 && middle < before - 2 && after > middle + 2) {
                dips += 1;
            }
        }
        expect(dips).toBe(0);
    });
});
