import { describe, expect, it } from "vite-plus/test";
import { formatJustCommand, isJustRecipeNamepath, shellQuote } from "./formatJustCommand";

describe("formatJustCommand", () => {
    it("accepts recipe namepaths including modules", () => {
        expect(isJustRecipeNamepath("build")).toBe(true);
        expect(isJustRecipeNamepath("foo::hello")).toBe(true);
        expect(isJustRecipeNamepath("rm -rf /")).toBe(false);
    });

    it("quotes arguments for POSIX shells", () => {
        expect(shellQuote("a'b", "linux")).toBe(`'a'\\''b'`);
        expect(formatJustCommand("deploy", ["prod east"], "linux")).toBe("just deploy 'prod east'");
    });

    it("rejects unsafe recipe names", () => {
        expect(formatJustCommand("build; reboot")).toBeUndefined();
    });
});
