import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { openPlayground } from "../../../test/support/browser";
import type { Browser, Page } from "playwright-core";

const fixture = "markdown/front-matter/test/fixtures/case-1.md";

describe("normal markdown front matter", () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
        const opened = await openPlayground(fixture, "title: Notes");
        browser = opened.browser;
        page = opened.page;
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("keeps the YAML front matter in the editor and previews a later rule", async () => {
        const text = (await page.locator("#editor .view-lines").innerText()).replaceAll(
            "\u00a0",
            " ",
        );
        expect(text).toContain("title: Notes");
        expect(text).toContain("draft: false");
        const dashLines = text.split("\n").filter((line) => line.includes("---"));
        expect(dashLines).toHaveLength(2);
        expect(await page.locator("#editor .inline-md-hr").count()).toBe(1);
    });

    it("colors keys, strings, and booleans as YAML", async () => {
        const colors = await page.waitForFunction(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const colorOf = (needle: string): string => {
                const spans = [...document.querySelectorAll("#editor .view-line span")];
                const span = spans.find((entry) => fold(entry.textContent) === needle);
                return span ? getComputedStyle(span).color : "";
            };
            const key = colorOf("title");
            const value = colorOf("Notes");
            const flag = colorOf("false");
            if (!key || !value || !flag || key === value || key === flag) {
                return null;
            }
            return { key, value, flag };
        });
        expect(await colors.jsonValue()).toMatchObject({
            key: expect.any(String),
            value: expect.any(String),
            flag: expect.any(String),
        });
    });

    it("paints the darker code-block background and a yaml label in the top right", async () => {
        const block = await page.evaluate(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const root = document.querySelector(".inline-md-root");
            const lines = [...document.querySelectorAll("#editor .view-line")];
            const titleLine = lines.find((line) => fold(line.textContent).includes("title:"));
            const opener = lines[0];
            if (!(root instanceof HTMLElement) || !titleLine || !opener) {
                return { backgroundMatchesCode: false, lang: "", langAtTopRight: false };
            }
            const probe = document.createElement("span");
            probe.style.backgroundColor = getComputedStyle(root)
                .getPropertyValue("--ib-md-code-block-background")
                .trim();
            document.body.append(probe);
            const codeBackground = getComputedStyle(probe).backgroundColor;
            probe.remove();
            const titleBox = titleLine.getBoundingClientRect();
            const painted = [...document.querySelectorAll("#editor .inline-md-code-line")].some(
                (entry) => {
                    const box = entry.getBoundingClientRect();
                    return (
                        box.top <= titleBox.top + 2 &&
                        box.bottom >= titleBox.bottom - 2 &&
                        getComputedStyle(entry).backgroundColor === codeBackground
                    );
                },
            );
            const label = [...document.querySelectorAll("#editor .inline-md-lang")].find(
                (entry) => fold(entry.textContent).trim() === "yaml",
            );
            const labelBox = label?.getBoundingClientRect();
            const openerBox = opener.getBoundingClientRect();
            const gap = labelBox ? openerBox.right - labelBox.right : -1;
            const langAtTopRight =
                !!labelBox &&
                labelBox.width > 0 &&
                labelBox.height > 0 &&
                Math.abs(labelBox.top - openerBox.top) <= 4 &&
                gap >= 8 &&
                gap <= 24 &&
                labelBox.left > openerBox.left + openerBox.width / 2;
            return {
                backgroundMatchesCode: painted,
                lang: label ? fold(label.textContent).trim() : "",
                langAtTopRight,
            };
        });
        expect(block.backgroundMatchesCode).toBe(true);
        expect(block.lang).toBe("yaml");
        expect(block.langAtTopRight).toBe(true);
    });

    it("does not offer skill properties or show a skill error", async () => {
        expect(await page.locator(".inline-md-skill-error-message").count()).toBe(0);
        const openerErrors = await page.evaluate(() => {
            const opener = document.querySelector("#editor .view-line:first-child");
            if (!opener) {
                return 0;
            }
            return opener.querySelectorAll(".inline-md-skill-error, .inline-md-skill-error-message")
                .length;
        });
        expect(openerErrors).toBe(0);
        await page.evaluate(() => {
            const api = (
                window as unknown as {
                    __inlineMarkdown: {
                        focus(): void;
                        getDocument(): string;
                        setCursor(offset: number): void;
                    };
                }
            ).__inlineMarkdown;
            const source = api.getDocument();
            const at = source.indexOf("draft: false");
            api.focus();
            api.setCursor(at + "draft: false".length);
        });
        await page.keyboard.press("Enter");
        await page.keyboard.type("n");
        await page.waitForFunction(() => {
            const text = (
                document.querySelector("#editor .view-lines")?.textContent ?? ""
            ).replaceAll("\u00a0", " ");
            return text.includes("draft: false") && text.includes("n");
        });
        expect(await page.locator(".suggest-widget.visible").count()).toBe(0);
        expect(await page.locator(".inline-md-skill-error-message").count()).toBe(0);
    });

    it("does not paint markdown bullets or list gaps on YAML sequence dashes", async () => {
        const yamlLine = await page.evaluate(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const line = [...document.querySelectorAll("#editor .view-line")].find((entry) =>
                fold(entry.textContent).includes("id: design-import"),
            );
            if (!line) {
                return { found: false, bulletCount: 0, gap: false };
            }
            return {
                found: true,
                bulletCount: line.querySelectorAll(".inline-md-list-mark").length,
                gap: line.classList.contains("inline-md-list-gap-after"),
            };
        });
        expect(yamlLine.found).toBe(true);
        expect(yamlLine.bulletCount).toBe(0);
        expect(yamlLine.gap).toBe(false);
    });

    it("keeps wrapped block scalar text aligned when the line contains a colon", async () => {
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
                    "---",
                    "description: |",
                    "  Search tool for modern web development best practices.",
                    "  Trigger immediately for: modals, tables, forms, validation, autofill, accessibility, custom selects, scrollbars, and image optimization.",
                    "---",
                    "",
                    "Body",
                    "",
                ].join("\n"),
            );
            api.setCursor(0);
        });
        await page.waitForFunction(() => {
            const text = (
                document.querySelector("#editor .view-lines")?.textContent ?? ""
            ).replaceAll("\u00a0", " ");
            return text.includes("Trigger immediately for:");
        });
        const edges = await page.evaluate(() => {
            const fold = (value: string | null) => (value ?? "").replaceAll("\u00a0", " ");
            const letterLeft = (line: Element | undefined): number => {
                if (!(line instanceof HTMLElement)) {
                    return 0;
                }
                const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
                let node = walker.nextNode();
                while (node) {
                    const value = node.textContent ?? "";
                    const index = value.search(/[A-Za-z]/);
                    if (index >= 0) {
                        const range = document.createRange();
                        range.setStart(node, index);
                        range.setEnd(node, index + 1);
                        return range.getBoundingClientRect().left;
                    }
                    node = walker.nextNode();
                }
                return 0;
            };
            const lines = [...document.querySelectorAll("#editor .view-line")];
            const first = lines.find((line) =>
                fold(line.textContent).includes("Trigger immediately for:"),
            );
            const firstIndex = first ? lines.indexOf(first) : -1;
            const wrap = firstIndex >= 0 ? lines[firstIndex + 1] : undefined;
            return {
                textLeft: letterLeft(first),
                wrapLeft: letterLeft(wrap),
                wrapText: fold(wrap?.textContent ?? ""),
            };
        });
        expect(edges.wrapText.length).toBeGreaterThan(0);
        expect(Math.abs(edges.wrapLeft - edges.textLeft)).toBeLessThan(2);
    });
});
