export interface YamlPaint {
    readonly start: number;
    readonly end: number;
    readonly className: string;
}

const KEYWORDS = new Set(["true", "false", "yes", "no", "on", "off", "null"]);

const YAML_KEY_LINE = /^(\s*)([^:#\s][^:#]*?)(\s*)(:)(\s*)(.*)$/;

function lineDisplayColumns(line: string, index: number, tabSize: number): number {
    const size = tabSize > 0 ? tabSize : 1;
    let columns = 0;
    for (let at = 0; at < index && at < line.length; at += 1) {
        columns += line[at] === "\t" ? size - (columns % size) : 1;
    }
    return columns;
}

/** Display columns before the first character of an inline YAML value (for wrapped-line indent). */
export function yamlFrontMatterWrapIndentColumns(line: string, tabSize: number): number {
    const trimmed = line.trimStart();
    if (trimmed === "" || trimmed === "---" || trimmed === "...") {
        return 0;
    }
    if (trimmed.startsWith("#")) {
        return 0;
    }
    const match = YAML_KEY_LINE.exec(line);
    if (!match) {
        return 0;
    }
    const value = match[6] ?? "";
    if (value.trim().length === 0) {
        return 0;
    }
    if (/^[>|][+-]?$/.test(value.trim())) {
        return 0;
    }
    const indent = match[1] ?? "";
    const key = match[2] ?? "";
    const colonSpaces = match[3] ?? "";
    const afterColon = match[5] ?? "";
    const valueStart = indent.length + key.length + colonSpaces.length + 1 + afterColon.length;
    return lineDisplayColumns(line, valueStart, tabSize);
}

/** Wrap indent for each front matter line. Block scalar text is not a key. */
export function yamlFrontMatterWrapIndentColumnsForLines(
    lines: readonly string[],
    tabSize: number,
): number[] {
    const indents: number[] = [];
    let blockIndent = -1;
    for (const line of lines) {
        const trimmed = line.trim();
        const indent = /^ */.exec(line)?.[0].length ?? 0;
        if (blockIndent >= 0) {
            if (trimmed.length > 0 && indent <= blockIndent) {
                blockIndent = -1;
            } else {
                indents.push(0);
                continue;
            }
        }
        indents.push(yamlFrontMatterWrapIndentColumns(line, tabSize));
        const match = YAML_KEY_LINE.exec(line);
        const value = match?.[6] ?? "";
        if (match && /^[>|][+-]?$/.test(value.trim())) {
            blockIndent = (match[1] ?? "").length;
        }
    }
    return indents;
}

function paint(paints: YamlPaint[], start: number, end: number, className: string): void {
    if (end > start) {
        paints.push({ start, end, className });
    }
}

function paintValue(paints: YamlPaint[], valueStart: number, value: string): void {
    const commentAt = value.search(/(?:^|\s)#/);
    const code = commentAt === -1 ? value : value.slice(0, commentAt);
    const trimmed = code.trim();
    if (trimmed.length > 0) {
        const at = code.indexOf(trimmed);
        const start = valueStart + at;
        if (KEYWORDS.has(trimmed)) {
            paint(paints, start, start + trimmed.length, "inline-md-yaml-boolean");
        } else if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
            paint(paints, start, start + trimmed.length, "inline-md-yaml-number");
        } else if (/^[>|][+-]?$/.test(trimmed)) {
            paint(paints, start, start + trimmed.length, "inline-md-yaml-operator");
        } else {
            paint(paints, start, start + trimmed.length, "inline-md-yaml-string");
        }
    }
    if (commentAt !== -1) {
        const hash = value.indexOf("#", commentAt);
        if (hash !== -1) {
            paint(paints, valueStart + hash, valueStart + value.length, "inline-md-yaml-comment");
        }
    }
}

export function paintYamlFrontMatter(text: string, from: number, to: number): YamlPaint[] {
    const paints: YamlPaint[] = [];
    let index = from;
    let blockIndent = -1;
    while (index < to) {
        const breakAt = text.indexOf("\n", index);
        const lineEnd = breakAt === -1 || breakAt >= to ? to : breakAt;
        const raw = text.slice(index, lineEnd);
        const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
        const contentEnd = index + line.length;
        const trimmed = line.trim();
        if (blockIndent >= 0) {
            const indent = /^ */.exec(line)?.[0].length ?? 0;
            if (trimmed.length > 0 && indent <= blockIndent) {
                blockIndent = -1;
            } else {
                paint(paints, index, contentEnd, "inline-md-yaml-string");
                index = lineEnd < to && text[lineEnd] === "\n" ? lineEnd + 1 : lineEnd;
                continue;
            }
        }
        if (trimmed === "---" || trimmed === "...") {
            const dash = line.indexOf(trimmed);
            paint(paints, index + dash, index + dash + trimmed.length, "inline-md-yaml-operator");
        } else if (trimmed.startsWith("#")) {
            const hash = line.indexOf("#");
            paint(paints, index + hash, contentEnd, "inline-md-yaml-comment");
        } else {
            const match = YAML_KEY_LINE.exec(line);
            if (match) {
                const indent = match[1] ?? "";
                const key = match[2] ?? "";
                const colonSpaces = match[3] ?? "";
                const afterColon = match[5] ?? "";
                const value = match[6] ?? "";
                const keyStart = index + indent.length;
                paint(paints, keyStart, keyStart + key.length, "inline-md-yaml-key");
                const colonAt = keyStart + key.length + colonSpaces.length;
                paint(paints, colonAt, colonAt + 1, "inline-md-yaml-operator");
                paintValue(paints, colonAt + 1 + afterColon.length, value);
                if (/^[>|][+-]?$/.test(value.trim())) {
                    blockIndent = indent.length;
                }
            }
        }
        index = lineEnd < to && text[lineEnd] === "\n" ? lineEnd + 1 : lineEnd;
    }
    return paints;
}

export const skillMarkdownLanguageId = "skill-markdown";

export const markdownFrontMatterLanguageId = "markdown-front-matter";
