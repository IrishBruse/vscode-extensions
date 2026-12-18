import { getActiveRepository } from "./resolveActiveRepository";

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function fsPathFromRootUri(value: unknown): string | undefined {
    if (!isRecord(value) || typeof value.fsPath !== "string" || value.fsPath.length === 0) {
        return undefined;
    }
    return value.fsPath;
}

export function repoRootFromCommandArgSync(arg: unknown): string | undefined {
    if (typeof arg === "string" && arg.length > 0) {
        return arg;
    }
    if (!isRecord(arg)) {
        return undefined;
    }
    if (typeof arg.repoRoot === "string" && arg.repoRoot.length > 0) {
        return arg.repoRoot;
    }
    return fsPathFromRootUri(arg.rootUri);
}

export async function repoRootFromCommandArg(arg: unknown): Promise<string | undefined> {
    return repoRootFromCommandArgSync(arg) ?? (await getActiveRepository())?.rootUri.fsPath;
}
