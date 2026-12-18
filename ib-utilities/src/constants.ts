export const Commands = {
    RelativeGoTo: `ib-utilities.relativeGoTo`,

    OpenSnippet: `ib-utilities.openSnippet`,

    ShowSnippetView: `ib-utilities.showSnippetView`,

    OpenPR: `ib-utilities.openPR`,

    OpenRepo: `ib-utilities.openRepo`,

    CreateDraftPR: `ib-utilities.createDraftPR`,

    MarkPrReady: `ib-utilities.markPrReady`,

    CopyPrUrl: `ib-utilities.copyPrUrl`,

    OpenPrReview: `ib-utilities.openPrReview`,

    RefreshSnippetView: `ib-utilities.refreshSnippetView`,

    AddSnippet: `ib-utilities.addSnippet`,

    EditSnippet: `ib-utilities.editSnippet`,

    DeleteSnippet: `ib-utilities.deleteSnippet`,

    TerminalPaste: `ib-utilities.terminalPaste`,

    OpenMermaidPreview: `ib-utilities.openMermaidPreview`,

    OpenMermaidSource: `ib-utilities.openMermaidSource`,

    OpenMermaidMarkdownPreview: `ib-utilities.openMermaidMarkdownPreview`,

    DiffWithBase: `ib-utilities.diffWithBase`,

    SetBaseBranch: `ib-utilities.setBaseBranch`,

    RevertBranchDiffHunk: `ib-utilities.revertBranchDiffHunk`,

    RevertBranchDiffSelection: `ib-utilities.revertBranchDiffSelection`,

    CopyScmResourcePath: `ib-utilities.copyScmResourcePath`,

    CopyScmResourceRelativePath: `ib-utilities.copyScmResourceRelativePath`,

    CopyGithubHeadFileUrl: `ib-utilities.copyGithubHeadFileUrl`,

    RevertToDisk: `ib-utilities.revertToDisk`,

    RefreshLocalPorts: `ib-utilities.refreshLocalPorts`,

    OpenLocalPort: `ib-utilities.openLocalPort`,

    KillLocalPort: `ib-utilities.killLocalPort`,

    RefreshTerminalAgents: `ib-utilities.refreshTerminalAgents`,

    FocusTerminalAgent: `ib-utilities.focusTerminalAgent`,

    SpawnGrokTerminal: `ib-utilities.spawnGrokTerminal`,

    ViewSnippetContainer: `workbench.view.snippetContainer`,
} as const;

export type Commands = (typeof Commands)[keyof typeof Commands];

export const ViewContainers = {
    SnippetContainer: `snippetContainer`,
} as const;

export const Views = {
    SnippetView: `snippetView`,

    LocalPorts: `ib-utilities.localPorts`,

    TerminalAgents: `ib-utilities.terminalAgents`,
} as const;

export const Configuration = {
    LanguageIdMappings: `ib-utilities.languageIdMappings`,

    GeneratedLanguageMappings: `ib-utilities.generatedLanguageMappings`,

    GithubGhPath: `ib-utilities.github.ghPath`,
} as const;

export const contributedLanguageIdToExtension: Record<string, string> = {
    mermaid: ".mmd",
    gherkin: ".feature",
};
