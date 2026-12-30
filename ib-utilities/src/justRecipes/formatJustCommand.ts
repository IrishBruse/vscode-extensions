const RECIPE_NAMEPATH = /^[A-Za-z_][A-Za-z0-9_-]*(?:::[A-Za-z_][A-Za-z0-9_-]*)*$/;

export function isJustRecipeNamepath(namepath: string): boolean {
    return RECIPE_NAMEPATH.test(namepath);
}

export function shellQuote(value: string, platform: NodeJS.Platform = process.platform): string {
    if (platform === "win32") {
        return `"${value.replace(/"/g, '\\"')}"`;
    }
    return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function formatJustCommand(
    namepath: string,
    args: readonly string[] = [],
    platform: NodeJS.Platform = process.platform,
): string | undefined {
    if (!isJustRecipeNamepath(namepath)) {
        return undefined;
    }
    return ["just", namepath, ...args.map((arg) => shellQuote(arg, platform))].join(" ");
}
