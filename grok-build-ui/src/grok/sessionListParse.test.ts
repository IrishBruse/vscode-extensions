import { describe, expect, it } from "vite-plus/test";
import { sessionKind } from "./grokSessionCatalog";

describe("sessionKind", () => {
    it("reads the Grok session kind", () => {
        expect(sessionKind({ "x.ai/session": { kind: "subagent" } })).toBe("subagent");
        expect(sessionKind({ "x.ai/session": { kind: "build" } })).toBe("build");
    });

    it("ignores metadata without a kind", () => {
        expect(sessionKind(null)).toBeUndefined();
        expect(sessionKind({ "x.ai/session": {} })).toBeUndefined();
    });
});
