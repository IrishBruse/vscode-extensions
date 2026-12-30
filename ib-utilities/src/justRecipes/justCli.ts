import { homedir } from "node:os";
import { asyncSpawn, type AsyncSpawnOptions } from "../lib/asyncSpawn/asyncSpawn";
import { parseJustDumpJson, type JustRecipe } from "./parseJustDump";

export type JustListResult =
    | { kind: "ok"; recipes: JustRecipe[] }
    | { kind: "error"; message: string };

export function justSpawnEnv(): NodeJS.ProcessEnv {
    const env = { ...process.env };
    if (process.platform === "win32") {
        return env;
    }
    const extras = [`${homedir()}/.local/bin`, "/usr/local/bin", "/usr/bin"];
    const pathValue = env.PATH ?? "";
    const parts = pathValue.split(":").filter(Boolean);
    for (const extra of extras.reverse()) {
        if (!parts.includes(extra)) {
            parts.unshift(extra);
        }
    }
    env.PATH = parts.join(":");
    return env;
}

export async function listJustRecipes(cwd: string): Promise<JustListResult> {
    let result;
    try {
        result = await asyncSpawn("just", ["--dump", "--dump-format", "json", "--color", "never"], {
            cwd,
            env: justSpawnEnv(),
        } satisfies AsyncSpawnOptions);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("ENOENT")) {
            return { kind: "error", message: "just is not on PATH" };
        }
        return { kind: "error", message };
    }
    if (result.status !== 0) {
        const detail =
            result.stderr.trim() || result.stdout.trim() || `just exited ${result.status}`;
        return { kind: "error", message: detail };
    }
    const parsed = parseJustDumpJson(result.stdout);
    if (parsed.kind === "invalid") {
        return { kind: "error", message: parsed.message };
    }
    return { kind: "ok", recipes: parsed.recipes };
}
