import { Uri } from "vscode";

const DIRECT_EDIT_SCHEMES = new Set(["file", "untitled", "vscode-remote", "vscode-vfs"]);

export function isDirectMarkdownEditUri(uri: Uri): boolean {
    return DIRECT_EDIT_SCHEMES.has(uri.scheme);
}

export function shouldUseMarkdownCustomEditor(uri: Uri): boolean {
    return uri.path.toLowerCase().endsWith(".md");
}
