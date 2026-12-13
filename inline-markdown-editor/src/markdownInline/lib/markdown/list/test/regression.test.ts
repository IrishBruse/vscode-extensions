import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { openPlayground } from "../../../test/support/browser";
import type { Browser, Page } from "playwright-core";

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
        expect(bullet?.height).toBeGreaterThan(paragraph?.height ?? 0);
        expect(bulletWrap?.height).toBe(bullet?.height);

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
        expect(bulletAfter?.height).toBeGreaterThan(paragraphAfter?.height ?? 0);
        expect(bulletWrapAfter?.height).toBe(bulletAfter?.height);
    });
});
