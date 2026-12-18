import type { ExtensionContext } from "vscode";
import { TerminalLocation, window, workspace } from "vscode";

function agentWorkspaceCwd(): string | undefined {
    const editor = window.activeTextEditor;
    if (editor) {
        const folder = workspace.getWorkspaceFolder(editor.document.uri);
        if (folder) {
            return folder.uri.fsPath;
        }
    }
    return workspace.workspaceFolders?.[0]?.uri.fsPath;
}

export async function spawnGrokEditorTerminal(context: ExtensionContext): Promise<void> {
    const terminal = window.createTerminal({
        name: "grok",
        cwd: agentWorkspaceCwd(),
        location: TerminalLocation.Editor,
    });
    context.subscriptions.push(terminal);
    terminal.show();
    terminal.sendText("grok", true);
}
