import { describe, expect, it } from "vite-plus/test";
import { formatIdleDuration } from "./formatDuration";

describe("formatIdleDuration", () => {
    it("formats minutes like the agents sidebar", () => {
        expect(formatIdleDuration(120_000)).toBe("2m");
        expect(formatIdleDuration(195_000)).toBe("3m");
    });
});
