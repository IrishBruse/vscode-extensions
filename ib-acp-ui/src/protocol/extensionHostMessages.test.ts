import { describe, expect, it } from "vite-plus/test";
import { promptImagesFromUnknown, tryParseWebviewMessage } from "./extensionHostMessages";

describe("promptImagesFromUnknown", () => {
    it("keeps base64 image attachments", () => {
        expect(promptImagesFromUnknown([{ data: "QUJD", mimeType: "image/png" }])).toEqual([
            { data: "QUJD", mimeType: "image/png" },
        ]);
    });

    it("rejects non-image mime types and malformed rows", () => {
        expect(
            promptImagesFromUnknown([
                { data: "QUJD", mimeType: "text/plain" },
                { data: "", mimeType: "image/png" },
                { mimeType: "image/png" },
                "image/png",
                null,
            ]),
        ).toEqual([]);
    });

    it("caps the attachment count", () => {
        const rows = Array.from({ length: 12 }, () => ({ data: "QUJD", mimeType: "image/png" }));
        expect(promptImagesFromUnknown(rows).length).toBe(8);
    });
});

describe("tryParseWebviewMessage", () => {
    it("parses send without images", () => {
        expect(tryParseWebviewMessage({ type: "send", body: "hi" })).toEqual({
            type: "send",
            body: "hi",
        });
    });

    it("parses send with valid images", () => {
        expect(
            tryParseWebviewMessage({
                type: "send",
                body: "hi",
                images: [{ data: "QUJD", mimeType: "image/png" }],
            }),
        ).toEqual({
            type: "send",
            body: "hi",
            images: [{ data: "QUJD", mimeType: "image/png" }],
        });
    });

    it("parses an open plan request", () => {
        expect(
            tryParseWebviewMessage({
                type: "openPlanFile",
                requestId: "plan-1",
                name: "Cloud band source",
                plan: "# Plan",
            }),
        ).toEqual({
            type: "openPlanFile",
            requestId: "plan-1",
            name: "Cloud band source",
            plan: "# Plan",
        });
        expect(
            tryParseWebviewMessage({ type: "openPlanFile", requestId: "plan-1", plan: "" }),
        ).toBeNull();
    });

    it("parses a live clock request", () => {
        expect(tryParseWebviewMessage({ type: "liveClock", active: true })).toEqual({
            type: "liveClock",
            active: true,
        });
        expect(tryParseWebviewMessage({ type: "liveClock", active: "yes" })).toBeNull();
    });

    it("parses a webview error report", () => {
        expect(
            tryParseWebviewMessage({
                type: "webviewError",
                source: "render",
                message: "Maximum update depth exceeded",
                stack: "Error: Maximum update depth exceeded",
            }),
        ).toEqual({
            type: "webviewError",
            source: "render",
            message: "Maximum update depth exceeded",
            stack: "Error: Maximum update depth exceeded",
        });
        expect(
            tryParseWebviewMessage({ type: "webviewError", source: "boot", message: " " }),
        ).toBeNull();
    });

    it("parses a visible-trace save with thought durations", () => {
        expect(
            tryParseWebviewMessage({
                type: "saveVisibleTrace",
                items: [{ type: "thought", text: "Planning.", durationMs: 3200 }],
                thoughtDurations: [900, 0, 3200],
            }),
        ).toEqual({
            type: "saveVisibleTrace",
            items: [{ type: "thought", text: "Planning.", durationMs: 3200 }],
            thoughtDurations: [900, 0, 3200],
        });
    });

    it("parses a visible-trace save with bash durations", () => {
        expect(
            tryParseWebviewMessage({
                type: "saveVisibleTrace",
                items: [],
                bashDurations: [{ toolCallId: "exec1", durationMs: 2100 }],
            }),
        ).toEqual({
            type: "saveVisibleTrace",
            items: [],
            bashDurations: [{ toolCallId: "exec1", durationMs: 2100 }],
        });
    });

    it("parses a recent-session dismiss", () => {
        expect(tryParseWebviewMessage({ type: "dismissRecentSession", sessionId: "s2" })).toEqual({
            type: "dismissRecentSession",
            sessionId: "s2",
        });
        expect(tryParseWebviewMessage({ type: "dismissRecentSession", sessionId: "" })).toBeNull();
    });

    it("drops invalid image lists", () => {
        expect(tryParseWebviewMessage({ type: "send", body: "hi", images: "nope" })).toEqual({
            type: "send",
            body: "hi",
        });
        expect(tryParseWebviewMessage({ type: "send", body: "hi", images: [] })).toEqual({
            type: "send",
            body: "hi",
        });
    });
});
