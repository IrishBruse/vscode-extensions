import { describe, expect, it } from "vite-plus/test";
import { formatSessionAge } from "./sessionAge";

describe("formatSessionAge", () => {
    const now = Date.parse("2026-12-30T22:00:00.000Z");

    it("formats recent session times", () => {
        expect(formatSessionAge("2026-12-30T21:59:30.000Z", now)).toBe("now");
        expect(formatSessionAge("2026-12-30T21:40:00.000Z", now)).toBe("20m");
        expect(formatSessionAge("2026-12-30T19:00:00.000Z", now)).toBe("3h");
        expect(formatSessionAge("2026-12-28T22:00:00.000Z", now)).toBe("2d");
    });
});
