import { env, ExtensionContext, SourceControl, Uri, window } from "vscode";
import { Commands } from "../../constants";
import { clearLegacyBranchReviewState } from "./clearLegacyReviewState";
import { createBlankDraftPullRequest } from "./createDraftPR";
import { getRepositoryByRoot } from "./getGitApi";
import { getPrInfo } from "./githubUrl";
import { markPullRequestReady } from "./markPrReady";
import { openBranchDiff } from "./openBranchDiff";
import { openPR } from "./openPR";
import { openRepo } from "./openRepo";
import { pickBaseBranchTarget } from "./pickBaseBranch";
import { getPrReviewStatus } from "./prReviewStatus";
import { registerBaseBranchOverrideStorage } from "./baseBranchOverride";
import { getActiveRepository } from "./resolveActiveRepository";
import { repoRootFromCommandArg } from "./repoRootFromCommandArg";
import { resolveBaseBranch } from "./resolveBaseBranch";
import { registerCommandIB } from "../vscode/vscode";

type GitCommandRepoItem = {
    readonly repoRoot?: string;
    readonly prUrl?: string;
    readonly reviewUrl?: string;
};

function isGitCommandRepoItem(value: unknown): value is GitCommandRepoItem {
    return typeof value === "object" && value !== null;
}

function repoRootFromItem(item: unknown): string | undefined {
    if (typeof item === "string" && item.length > 0) {
        return item;
    }
    if (isGitCommandRepoItem(item) && item.repoRoot) {
        return item.repoRoot;
    }
    return undefined;
}

const creatingDraftPrFor = new Set<string>();
const markingPrReadyFor = new Set<string>();

async function runOpenRepo(repoPath?: string | SourceControl): Promise<void> {
    const repoRoot =
        typeof repoPath === "string"
            ? repoPath
            : (repoPath?.rootUri?.fsPath ?? (await getActiveRepository())?.rootUri.fsPath);
    if (!repoRoot) {
        void window.showWarningMessage("No active git repository. Select one in Source Control.");
        return;
    }
    const sourceControl = repoPath && typeof repoPath !== "string" ? repoPath : undefined;
    await openRepo(sourceControl, repoRoot);
}

async function runOpenPr(item?: unknown): Promise<void> {
    if (isGitCommandRepoItem(item) && item.prUrl) {
        await env.openExternal(Uri.parse(item.prUrl));
        return;
    }
    if (isGitCommandRepoItem(item) && item.repoRoot) {
        await openPR(undefined, item.repoRoot);
        return;
    }

    const repoRoot = await repoRootFromCommandArg(item);
    if (!repoRoot) {
        void window.showWarningMessage("No active git repository. Select one in Source Control.");
        return;
    }
    const sourceControl =
        item && typeof item === "object" && item !== null && "rootUri" in item
            ? (item as SourceControl)
            : undefined;
    await openPR(sourceControl, repoRoot);
}

async function runDiffWithBase(item?: unknown): Promise<void> {
    const repoRoot = await repoRootFromCommandArg(item);
    if (!repoRoot) {
        void window.showWarningMessage("No active git repository. Select one in Source Control.");
        return;
    }
    await openBranchDiff(repoRoot);
}

async function runCreateDraftPr(item?: unknown): Promise<void> {
    const repoRoot = repoRootFromItem(item) ?? (await getActiveRepository())?.rootUri.fsPath;
    if (!repoRoot) {
        void window.showWarningMessage("No active git repository. Select one in Source Control.");
        return;
    }
    if (creatingDraftPrFor.has(repoRoot)) {
        return;
    }

    const repository = getRepositoryByRoot(repoRoot) ?? (await getActiveRepository());
    const branch = repository?.state.HEAD?.name;
    if (!repository || !branch) {
        void window.showWarningMessage("No named branch checked out.");
        return;
    }

    const base = await resolveBaseBranch(repository);
    const baseBranch = base ? base.name.replace(/^origin\//, "") : "main";

    creatingDraftPrFor.add(repoRoot);
    try {
        const pr = await createBlankDraftPullRequest(repoRoot, branch, baseBranch);
        if (!pr) {
            return;
        }
        await env.openExternal(Uri.parse(pr.url));
    } finally {
        creatingDraftPrFor.delete(repoRoot);
    }
}

async function runOpenPrReview(item?: unknown): Promise<void> {
    const repoRoot = repoRootFromItem(item) ?? (await getActiveRepository())?.rootUri.fsPath;
    if (!repoRoot) {
        void window.showWarningMessage("No active git repository. Select one in Source Control.");
        return;
    }

    let reviewUrl = isGitCommandRepoItem(item) ? item.reviewUrl : undefined;
    if (!reviewUrl) {
        const repository = getRepositoryByRoot(repoRoot) ?? (await getActiveRepository());
        const branch = repository?.state.HEAD?.name;
        if (!branch) {
            void window.showWarningMessage("No named branch checked out.");
            return;
        }

        const pr = await getPrInfo(repoRoot, branch);
        if (!pr) {
            void window.showWarningMessage("No pull request found for the current branch.");
            return;
        }

        reviewUrl = (await getPrReviewStatus(repoRoot, pr.number))?.url;
    }

    if (!reviewUrl) {
        void window.showWarningMessage("No PR review activity to open.");
        return;
    }

    await env.openExternal(Uri.parse(reviewUrl));
}

async function runCopyPrUrl(item?: unknown): Promise<void> {
    const repoRoot = repoRootFromItem(item) ?? (await getActiveRepository())?.rootUri.fsPath;
    if (!repoRoot) {
        void window.showWarningMessage("No active git repository. Select one in Source Control.");
        return;
    }

    let url = isGitCommandRepoItem(item) ? item.prUrl : undefined;
    if (!url) {
        const repository = getRepositoryByRoot(repoRoot) ?? (await getActiveRepository());
        const branch = repository?.state.HEAD?.name;
        if (!branch) {
            void window.showWarningMessage("No named branch checked out.");
            return;
        }
        url = (await getPrInfo(repoRoot, branch))?.url;
    }

    if (!url) {
        void window.showWarningMessage("No pull request URL available.");
        return;
    }

    await env.clipboard.writeText(url);
    void window.showInformationMessage("PR URL copied to clipboard.");
}

async function runMarkPrReady(item?: unknown): Promise<void> {
    const repoRoot = repoRootFromItem(item) ?? (await getActiveRepository())?.rootUri.fsPath;
    if (!repoRoot) {
        void window.showWarningMessage("No active git repository. Select one in Source Control.");
        return;
    }
    if (markingPrReadyFor.has(repoRoot)) {
        return;
    }

    const repository = getRepositoryByRoot(repoRoot) ?? (await getActiveRepository());
    const branch = repository?.state.HEAD?.name;
    if (!repository || !branch) {
        void window.showWarningMessage("No named branch checked out.");
        return;
    }

    markingPrReadyFor.add(repoRoot);
    try {
        await markPullRequestReady(repoRoot, branch);
    } finally {
        markingPrReadyFor.delete(repoRoot);
    }
}

export function activateGitCommands(context: ExtensionContext): void {
    void clearLegacyBranchReviewState(context);
    registerBaseBranchOverrideStorage(context);

    registerCommandIB(Commands.DiffWithBase, (item) => runDiffWithBase(item), context);
    registerCommandIB(
        Commands.SetBaseBranch,
        (item?: unknown) => pickBaseBranchTarget(repoRootFromItem(item)),
        context,
    );
    registerCommandIB(Commands.OpenPR, (item) => runOpenPr(item), context);
    registerCommandIB(Commands.OpenRepo, (repoPath) => runOpenRepo(repoPath), context);
    registerCommandIB(Commands.CreateDraftPR, (item) => runCreateDraftPr(item), context);
    registerCommandIB(Commands.MarkPrReady, (item) => runMarkPrReady(item), context);
    registerCommandIB(Commands.CopyPrUrl, (item) => runCopyPrUrl(item), context);
    registerCommandIB(Commands.OpenPrReview, (item) => runOpenPrReview(item), context);
}
