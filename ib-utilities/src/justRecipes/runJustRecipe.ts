import type { ExtensionContext } from "vscode";
import { window } from "vscode";
import { formatJustCommand } from "./formatJustCommand";
import type { JustRecipe } from "./parseJustDump";

export type JustRecipeRun = {
    recipe: JustRecipe;
    cwd: string;
};

async function promptRequiredArgs(recipe: JustRecipe): Promise<string[] | undefined> {
    const args: string[] = [];
    for (const name of recipe.requiredParams) {
        const value = await window.showInputBox({
            title: `just ${recipe.namepath}`,
            prompt: `Value for ${name}`,
            ignoreFocusOut: true,
        });
        if (value === undefined) {
            return undefined;
        }
        args.push(value);
    }
    return args;
}

export async function runJustRecipe(
    context: ExtensionContext,
    run: JustRecipeRun | undefined,
): Promise<void> {
    if (!run) {
        return;
    }
    const args = await promptRequiredArgs(run.recipe);
    if (!args) {
        return;
    }
    const command = formatJustCommand(run.recipe.namepath, args);
    if (!command) {
        void window.showErrorMessage(`Cannot run just recipe ${run.recipe.namepath}`);
        return;
    }
    const terminal = window.createTerminal({
        name: `just ${run.recipe.namepath}`,
        cwd: run.cwd,
    });
    context.subscriptions.push(terminal);
    terminal.show();
    terminal.sendText(command, true);
}
