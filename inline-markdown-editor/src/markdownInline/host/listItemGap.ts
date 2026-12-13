import { workspace } from "vscode";

export function listItemGapEnabled(): boolean {
    const value = workspace.getConfiguration("markdownInlineEditor").get<unknown>("listItemGap");
    return value !== false;
}
