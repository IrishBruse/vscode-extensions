import { type ExtensionContext, commands } from "vscode";
import { openGrokBuildUiPanel } from "./host/grokBuildUiPanel";

export function activate(context: ExtensionContext): void {
    context.subscriptions.push(
        commands.registerCommand("grok-build-ui.openChat", () => {
            openGrokBuildUiPanel(context);
        }),
    );
}

export function deactivate(): void {}
