/// <reference types="node" />
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { listJustRecipes } from "./justCli";

describe("listJustRecipes", () => {
    it("reads recipes and descriptions from a justfile", async () => {
        const cwd = mkdtempSync(join(tmpdir(), "ib-just-"));
        writeFileSync(
            join(cwd, "justfile"),
            ["# Build the project.", "build:", "    echo build", ""].join("\n"),
        );

        const result = await listJustRecipes(cwd);
        if (result.kind === "error" && result.message === "just is not on PATH") {
            return;
        }

        expect(result).toEqual({
            kind: "ok",
            recipes: [
                {
                    namepath: "build",
                    doc: "Build the project.",
                    signature: "build",
                    groups: [],
                    requiredParams: [],
                },
            ],
        });
    });
});
