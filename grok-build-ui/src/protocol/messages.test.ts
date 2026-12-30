import { describe, expect, it } from "vite-plus/test";
import { parseWebviewToHostMessage } from "./messages";

describe("parseWebviewToHostMessage", () => {
    it("parses ready", () => {
        expect(parseWebviewToHostMessage({ type: "ready" })).toEqual({ type: "ready" });
    });

    it("parses send text", () => {
        expect(parseWebviewToHostMessage({ type: "send", text: "hello" })).toEqual({
            type: "send",
            text: "hello",
        });
    });

    it("rejects malformed payloads", () => {
        expect(parseWebviewToHostMessage(null)).toBeUndefined();
        expect(parseWebviewToHostMessage({ type: "send" })).toBeUndefined();
        expect(parseWebviewToHostMessage({ type: "unknown" })).toBeUndefined();
    });
});
