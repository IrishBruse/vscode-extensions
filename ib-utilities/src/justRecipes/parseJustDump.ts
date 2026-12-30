export type JustRecipe = {
    namepath: string;
    doc: string | undefined;
    signature: string;
    groups: string[];
    requiredParams: string[];
};

export type JustDumpParse =
    | { kind: "ok"; recipes: JustRecipe[] }
    | { kind: "invalid"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
    const value = record[key];
    return typeof value === "string" ? value : undefined;
}

function formatParameter(parameter: Record<string, unknown>): string | undefined {
    const name = stringField(parameter, "name");
    if (!name) {
        return undefined;
    }
    const kind = stringField(parameter, "kind");
    const prefix = kind === "star" ? "*" : kind === "plus" ? "+" : "";
    const defaultValue = parameter.default;
    if (typeof defaultValue === "string") {
        return `${prefix}${name}=${JSON.stringify(defaultValue)}`;
    }
    return `${prefix}${name}`;
}

function requiredParamName(parameter: Record<string, unknown>): string | undefined {
    const name = stringField(parameter, "name");
    if (!name) {
        return undefined;
    }
    if (parameter.default !== null && parameter.default !== undefined) {
        return undefined;
    }
    const kind = stringField(parameter, "kind");
    if (kind === "star") {
        return undefined;
    }
    return name;
}

function recipeGroups(recipe: Record<string, unknown>): string[] {
    const attributes = recipe.attributes;
    if (!Array.isArray(attributes)) {
        return [];
    }
    const groups: string[] = [];
    for (const attribute of attributes) {
        if (!isRecord(attribute)) {
            continue;
        }
        const group = attribute.group;
        if (typeof group === "string" && group.length > 0) {
            groups.push(group);
        }
    }
    return groups;
}

function parseRecipe(value: unknown): JustRecipe | undefined {
    if (!isRecord(value) || value.private === true) {
        return undefined;
    }
    const namepath = stringField(value, "namepath") ?? stringField(value, "name");
    if (!namepath) {
        return undefined;
    }
    const parameters = Array.isArray(value.parameters) ? value.parameters : [];
    const signatureParts = [namepath];
    const requiredParams: string[] = [];
    for (const parameter of parameters) {
        if (!isRecord(parameter)) {
            continue;
        }
        const formatted = formatParameter(parameter);
        if (formatted) {
            signatureParts.push(formatted);
        }
        const required = requiredParamName(parameter);
        if (required) {
            requiredParams.push(required);
        }
    }
    const doc = stringField(value, "doc");
    return {
        namepath,
        doc: doc && doc.length > 0 ? doc : undefined,
        signature: signatureParts.join(" "),
        groups: recipeGroups(value),
        requiredParams,
    };
}

function collectRecipes(dump: Record<string, unknown>, into: JustRecipe[]): void {
    const recipes = dump.recipes;
    if (isRecord(recipes)) {
        for (const recipe of Object.values(recipes)) {
            const parsed = parseRecipe(recipe);
            if (parsed) {
                into.push(parsed);
            }
        }
    }
    const modules = dump.modules;
    if (isRecord(modules)) {
        for (const nested of Object.values(modules)) {
            if (isRecord(nested)) {
                collectRecipes(nested, into);
            }
        }
    }
}

export function parseJustDump(value: unknown): JustDumpParse {
    if (!isRecord(value)) {
        return { kind: "invalid", message: "just dump was not an object" };
    }
    const recipes: JustRecipe[] = [];
    collectRecipes(value, recipes);
    recipes.sort((a, b) => a.namepath.localeCompare(b.namepath));
    return { kind: "ok", recipes };
}

export function parseJustDumpJson(text: string): JustDumpParse {
    try {
        const parsed: unknown = JSON.parse(text);
        return parseJustDump(parsed);
    } catch {
        return { kind: "invalid", message: "just dump was not valid JSON" };
    }
}
