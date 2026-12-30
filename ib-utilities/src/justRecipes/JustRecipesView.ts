import {
    Event,
    EventEmitter,
    ExtensionContext,
    ThemeIcon,
    TreeDataProvider,
    TreeItem,
    TreeItemCollapsibleState,
    window,
    workspace,
} from "vscode";
import { Commands, Views } from "../constants";
import { registerCommandIB } from "../lib/vscode/vscode";
import { listJustRecipes } from "./justCli";
import type { JustRecipe } from "./parseJustDump";
import { runJustRecipe, type JustRecipeRun } from "./runJustRecipe";

type FolderRecipes = {
    cwd: string;
    label: string;
    recipes: JustRecipe[];
    error: string | undefined;
};

class FolderItem extends TreeItem {
    constructor(readonly folder: FolderRecipes) {
        super(folder.label, TreeItemCollapsibleState.Expanded);
        this.id = `folder:${folder.cwd}`;
        this.contextValue = "justFolder";
        this.iconPath = ThemeIcon.Folder;
    }
}

class GroupItem extends TreeItem {
    constructor(
        readonly cwd: string,
        readonly group: string,
        readonly recipes: JustRecipe[],
    ) {
        super(group, TreeItemCollapsibleState.Expanded);
        this.id = `group:${cwd}:${group}`;
        this.contextValue = "justGroup";
    }
}

class RecipeItem extends TreeItem {
    constructor(
        readonly recipe: JustRecipe,
        readonly cwd: string,
    ) {
        super(recipe.namepath, TreeItemCollapsibleState.None);
        this.id = `recipe:${cwd}:${recipe.namepath}`;
        this.description =
            recipe.doc ?? (recipe.signature === recipe.namepath ? undefined : recipe.signature);
        this.tooltip = [recipe.signature, recipe.doc, cwd].filter(Boolean).join("\n");
        this.contextValue = "justRecipe";
        this.iconPath = new ThemeIcon("play");
        this.command = {
            title: "Run recipe",
            command: Commands.RunJustRecipe,
            arguments: [{ recipe, cwd } satisfies JustRecipeRun],
        };
    }
}

class MessageItem extends TreeItem {
    constructor(label: string, icon?: string) {
        super(label, TreeItemCollapsibleState.None);
        this.contextValue = "info";
        if (icon) {
            this.iconPath = new ThemeIcon(icon);
        }
    }
}

function workspaceFolders(): { cwd: string; label: string }[] {
    return (workspace.workspaceFolders ?? []).map((folder) => ({
        cwd: folder.uri.fsPath,
        label: folder.name,
    }));
}

export class JustRecipesViewProvider implements TreeDataProvider<TreeItem> {
    private changeEvent = new EventEmitter<TreeItem | undefined>();
    private generation = 0;
    private folders: FolderRecipes[] = [];
    private signature = "";

    get onDidChangeTreeData(): Event<TreeItem | undefined> {
        return this.changeEvent.event;
    }

    static activate(context: ExtensionContext): void {
        const provider = new JustRecipesViewProvider();
        const treeView = window.createTreeView(Views.JustRecipes, {
            treeDataProvider: provider,
            showCollapseAll: true,
        });
        context.subscriptions.push(treeView);
        context.subscriptions.push(
            treeView.onDidChangeVisibility((event) => {
                if (event.visible) {
                    void provider.refresh();
                }
            }),
        );
        if (treeView.visible) {
            void provider.refresh();
        }

        const watcher = workspace.createFileSystemWatcher("**/{justfile,.justfile,Justfile}");
        const refresh = () => {
            void provider.refresh();
        };
        context.subscriptions.push(watcher);
        context.subscriptions.push(watcher.onDidChange(refresh));
        context.subscriptions.push(watcher.onDidCreate(refresh));
        context.subscriptions.push(watcher.onDidDelete(refresh));
        context.subscriptions.push(workspace.onDidChangeWorkspaceFolders(refresh));

        registerCommandIB(Commands.RefreshJustRecipes, () => provider.refresh(), context);
        registerCommandIB(
            Commands.RunJustRecipe,
            (run?: JustRecipeRun) => runJustRecipe(context, run),
            context,
        );
    }

    getTreeItem(element: TreeItem): TreeItem {
        return element;
    }

    getChildren(element?: TreeItem): TreeItem[] {
        if (element instanceof FolderItem) {
            return childrenForFolder(element.folder, false);
        }
        if (element instanceof GroupItem) {
            return element.recipes.map((recipe) => new RecipeItem(recipe, element.cwd));
        }
        if (this.folders.length === 0) {
            return [new MessageItem("Open a folder to list just recipes")];
        }
        if (this.folders.length === 1) {
            return childrenForFolder(this.folders[0], true);
        }
        return this.folders.map((folder) => new FolderItem(folder));
    }

    async refresh(): Promise<void> {
        const generation = ++this.generation;
        const folders = workspaceFolders();
        const loaded = await Promise.all(
            folders.map(async (folder) => {
                const result = await listJustRecipes(folder.cwd);
                if (result.kind === "error") {
                    return {
                        cwd: folder.cwd,
                        label: folder.label,
                        recipes: [],
                        error: result.message,
                    } satisfies FolderRecipes;
                }
                return {
                    cwd: folder.cwd,
                    label: folder.label,
                    recipes: result.recipes,
                    error: undefined,
                } satisfies FolderRecipes;
            }),
        );
        if (generation !== this.generation) {
            return;
        }
        this.folders = loaded;
        this.publish();
    }

    private publish(): void {
        const signature = this.folders
            .map(
                (folder) =>
                    `${folder.cwd}:${folder.error ?? ""}:${folder.recipes
                        .map(
                            (recipe) =>
                                `${recipe.namepath}:${recipe.doc ?? ""}:${recipe.signature}`,
                        )
                        .join(",")}`,
            )
            .join("|");
        if (signature === this.signature) {
            return;
        }
        this.signature = signature;
        this.changeEvent.fire(undefined);
    }
}

function childrenForFolder(folder: FolderRecipes, showEmpty: boolean): TreeItem[] {
    if (folder.error) {
        return [new MessageItem(folder.error, "error")];
    }
    if (folder.recipes.length === 0) {
        return showEmpty ? [new MessageItem("No just recipes")] : [];
    }
    const grouped = new Map<string, JustRecipe[]>();
    const ungrouped: JustRecipe[] = [];
    for (const recipe of folder.recipes) {
        if (recipe.groups.length === 0) {
            ungrouped.push(recipe);
            continue;
        }
        for (const group of recipe.groups) {
            const bucket = grouped.get(group) ?? [];
            bucket.push(recipe);
            grouped.set(group, bucket);
        }
    }
    if (grouped.size === 0) {
        return folder.recipes.map((recipe) => new RecipeItem(recipe, folder.cwd));
    }
    const items: TreeItem[] = [...grouped.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([group, recipes]) => new GroupItem(folder.cwd, group, recipes));
    items.push(...ungrouped.map((recipe) => new RecipeItem(recipe, folder.cwd)));
    return items;
}
