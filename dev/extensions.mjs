import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

/** VS Code extensions under git submodules (not npm workspaces). */
const SUBMODULE_EXTENSION_DIRS = ["agent-canvas/editors/vscode"];

export function getRepoRoot() {
    return repoRoot;
}

function isExtensionPackage(pkg) {
    return pkg.private !== true && Boolean(pkg.publisher) && Boolean(pkg.engines?.vscode);
}

function extensionFromPackageJson(relativeDir, { submodule = false } = {}) {
    const dir = join(repoRoot, relativeDir);
    const packageJsonPath = join(dir, "package.json");
    if (!existsSync(packageJsonPath)) {
        return null;
    }

    const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8"));
    if (!isExtensionPackage(pkg)) {
        return null;
    }

    return {
        name: pkg.name,
        displayName: pkg.displayName ?? pkg.name,
        version: pkg.version,
        dir,
        relativeDir,
        packageJsonPath,
        changelogPath: join(dir, "CHANGELOG.md"),
        submodule,
    };
}

export function listExtensions() {
    return readdirSync(repoRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => extensionFromPackageJson(entry.name))
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));
}

export function listInstallableExtensions() {
    const workspace = listExtensions();
    const submodules = SUBMODULE_EXTENSION_DIRS.map((relativeDir) =>
        extensionFromPackageJson(relativeDir, { submodule: true }),
    ).filter(Boolean);
    return [...workspace, ...submodules].sort((a, b) => a.name.localeCompare(b.name));
}

export function findExtension(nameOrDir) {
    const extensions = listInstallableExtensions();
    return (
        extensions.find(
            (extension) =>
                extension.name === nameOrDir ||
                extension.relativeDir === nameOrDir ||
                extension.relativeDir === `ib-${nameOrDir}` ||
                extension.relativeDir.endsWith(`/${nameOrDir}`),
        ) ?? null
    );
}

export function readJson(path) {
    return JSON.parse(readFileSync(path, "utf8"));
}

export function writeJson(path, value) {
    writeFileSync(path, `${JSON.stringify(value, null, 4)}\n`);
}

export function readText(path) {
    return readFileSync(path, "utf8");
}

export function writeText(path, value) {
    writeFileSync(path, value);
}
