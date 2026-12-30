import { describe, expect, it } from "vite-plus/test";
import { appendTranscriptChunk } from "./chatTranscript";
import { chatTitle, NEW_CHAT_TITLE } from "./chatTitle";

describe("appendTranscriptChunk", () => {
    it("merges consecutive chunks from the same speaker", () => {
        const items = appendTranscriptChunk(
            appendTranscriptChunk([], { kind: "user", text: "hi" }),
            { kind: "agent", text: "Hi. " },
        );
        expect(appendTranscriptChunk(items, { kind: "agent", text: "What next?" })).toEqual([
            { kind: "user", text: "hi" },
            { kind: "agent", text: "Hi. What next?" },
        ]);
    });
});

describe("chatTitle", () => {
    it("prefers the Grok session title", () => {
        expect(chatTitle("Markdown editor bugfixes", "fix the editor")).toBe(
            "Markdown editor bugfixes",
        );
    });

    it("falls back to the first prompt line", () => {
        expect(chatTitle(undefined, "  move the agents tab\nand the icon")).toBe(
            "move the agents tab",
        );
    });

    it("uses New chat when there is no title yet", () => {
        expect(chatTitle(null)).toBe(NEW_CHAT_TITLE);
    });
});
