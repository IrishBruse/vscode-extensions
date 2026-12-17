import { commands, window, type Uri } from "vscode";
import { getActiveMarkdownUri } from "../markdownInline/host";

export async function openMarkdownSource(resource?: Uri): Promise<void> {
    const uri = resource ?? getActiveMarkdownUri();
    if (!uri) {
        return;
    }

    const activeTab = window.tabGroups.activeTabGroup.activeTab;
    const viewColumn = activeTab?.group.viewColumn;
    await commands.executeCommand(
        "vscode.openWith",
        uri,
        "default",
        viewColumn === undefined ? { override: true } : { override: true, viewColumn },
    );
}
