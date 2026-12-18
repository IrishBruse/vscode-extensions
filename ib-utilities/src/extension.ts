import { ExtensionContext, window } from "vscode";
import { activateDiskEditorConflict } from "./diskConflict/activateDiskEditorConflict";
import { activateBranchDiffRevert } from "./lib/git/branchDiffRevert";
import { syncBranchDiffWorkingTreeFiles } from "./lib/git/branchDiffFiles";
import { openMermaidPreview } from "./commands/openMermaidPreview";
import { openMermaidSource } from "./commands/openMermaidSource";
import { activateRelativeGoTo, relativeGoTo } from "./commands/relativeGoTo";
import { terminalPaste } from "./commands/terminalPaste";
import { activateGitCommands } from "./lib/git/activateGitCommands";
import { registerMermaidCustomEditor } from "./mermaidEditor/MermaidCustomEditorProvider";
import { registerMarkdownMermaidFeatures } from "./mermaidEditor/registerMarkdownMermaid";
import { LocalPortsViewProvider } from "./ports/LocalPortsView";
import { TerminalAgentsViewProvider } from "./terminalAgents/TerminalAgentsView";
import { SnippetViewProvider } from "./snippetEditor/SnippetView";
import { copyScmResourcePath, copyScmResourceRelativePath } from "./scm/copyResourcePath";
import { copyGithubHeadFileUrl } from "./scm/copyGithubHeadFileUrl";
import { registerCommandIB } from "./lib/vscode/vscode";
import { setStoragePaths } from "./lib/vscode/storagePaths";
import { Commands } from "./constants";

export function activate(context: ExtensionContext) {
    setStoragePaths(context.globalStorageUri);

    activateRelativeGoTo(context);
    registerCommandIB(Commands.RelativeGoTo, relativeGoTo, context);
    registerCommandIB(Commands.TerminalPaste, terminalPaste, context);
    registerCommandIB(Commands.OpenMermaidPreview, openMermaidPreview, context);
    registerCommandIB(Commands.OpenMermaidSource, openMermaidSource, context);
    registerCommandIB(Commands.CopyScmResourcePath, copyScmResourcePath, context);
    registerCommandIB(Commands.CopyScmResourceRelativePath, copyScmResourceRelativePath, context);
    registerCommandIB(Commands.CopyGithubHeadFileUrl, copyGithubHeadFileUrl, context);

    registerMermaidCustomEditor(context);
    registerMarkdownMermaidFeatures(context);
    SnippetViewProvider.activate(context);
    activateDiskEditorConflict(context);
    activateBranchDiffRevert(context);
    context.subscriptions.push(
        window.tabGroups.onDidChangeTabs(() => syncBranchDiffWorkingTreeFiles()),
    );
    activateGitCommands(context);
    LocalPortsViewProvider.activate(context);
    TerminalAgentsViewProvider.activate(context);
}

export function deactivate(): Promise<void> {
    return SnippetViewProvider.deactivate();
}
