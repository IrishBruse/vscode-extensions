import { commands, window, type ExtensionContext } from "vscode";
import { AgentsViewProvider, AGENTS_VIEW_ID } from "./host/agentsView";
import { GrokChatHost } from "./host/grokChatHost";
import { getWorkspaceRootPath } from "./grok/grokBuildUiSession";
import { GrokSessionCatalog } from "./grok/grokSessionCatalog";

let catalog: GrokSessionCatalog | undefined;
let host: GrokChatHost | undefined;

export function activate(context: ExtensionContext): void {
    catalog = new GrokSessionCatalog(getWorkspaceRootPath());
    host = new GrokChatHost(context, catalog);
    const agents = new AgentsViewProvider(host, () => catalog?.list() ?? Promise.resolve([]));
    host.onDidChange(() => {
        void agents.refresh();
    });

    const tree = window.createTreeView(AGENTS_VIEW_ID, {
        treeDataProvider: agents,
        showCollapseAll: true,
    });
    context.subscriptions.push(tree);
    context.subscriptions.push(
        tree.onDidChangeVisibility((event) => {
            if (event.visible) {
                void agents.refresh();
            }
        }),
    );
    if (tree.visible) {
        void agents.refresh();
    }

    context.subscriptions.push(
        commands.registerCommand("grok-build-ui.openChat", () => {
            host?.openOrRevealActiveChat();
        }),
        commands.registerCommand("grok-build-ui.newChat", () => {
            host?.openNewChat();
            void agents.refresh();
        }),
        commands.registerCommand("grok-build-ui.refreshAgents", () => {
            void agents.refresh();
        }),
        commands.registerCommand("grok-build-ui.openDraftChat", (localId?: string) => {
            if (localId === undefined) {
                return;
            }
            host?.revealChat(localId);
        }),
        commands.registerCommand("grok-build-ui.openAgentChat", (sessionId?: string) => {
            if (sessionId === undefined) {
                return;
            }
            const session = agents.sessionById(sessionId);
            if (session === undefined) {
                return;
            }
            host?.openSession(session);
        }),
    );
    context.subscriptions.push({
        dispose: () => {
            host?.dispose();
            catalog?.dispose();
            host = undefined;
            catalog = undefined;
        },
    });
}

export function deactivate(): void {
    host?.dispose();
    catalog?.dispose();
    host = undefined;
    catalog = undefined;
}
