---
name: install
description: >
    Install a vscode-extensions monorepo package into VS Code (never Cursor or Grok Build).
    Always bump package.json (patch or minor) and stamp CHANGELOG before packaging the VSIX.
    Use when the user asks to install, reinstall, or locally deploy an extension; runs /install;
    or says "install to VS Code", "install inline-markdown-editor", "package and install", etc.
---

# Install extension into VS Code

Read the target package's `AGENTS.md` when it exists and run any extra install steps it describes in addition to this workflow.

## Target editor

Install **only** into **VS Code** via the `code` CLI.

- Run `node dev/install-local.mjs` from the **monorepo root** without `--cli`, or with `--cli code` if you must pass it explicitly.
- Do **not** use `cursor`, Grok Build, or any other editor CLI for install.
- Do **not** set `VSCODE_CLI` or `CODE_CLI` to Cursor for this workflow. If those env vars point at Cursor, override for the install command (e.g. `CODE_CLI= code` or `env -u VSCODE_CLI -u CODE_CLI node dev/install-local.mjs …`).
- Do **not** tell the user to load the VSIX in Cursor/Grok Build instead.

Resolve the VS Code CLI with `command -v code` when needed. On this machine VS Code is often `/usr/bin/code`.

## Version bump (required)

Never install without bumping the version in the package's `package.json`. Use **patch** for fixes and small tweaks; use **minor** for user-facing features or when the user asks for a minor bump. Do not bump major unless the user explicitly requests it.

After choosing `x.y.z`:

1. Set `version` in `<package>/package.json`.
2. Sync `package-lock.json`: update `packages["<workspace-dir>"]` and `packages["node_modules/<name>"]` `.version` to match (same as `dev/release.mjs`), or run `npm install` at the repo root if you prefer.
3. Stamp `<package>/CHANGELOG.md`: move bullets under `## Unreleased` into a new `## x.y.z` section (keep an empty `## Unreleased` above it). Follow root `AGENTS.md` changelog style. If `## Unreleased` has no user-facing bullets, add one short bullet for what is being installed, or ask the user what to record—do not stamp with an empty release section.

Skip git commits unless the user asked to commit.

## Install

From the repo root:

```bash
node dev/install-local.mjs --package <package-name>
```

Examples: `inline-markdown-editor`, `ib-utilities`, `grok-build-ui`, `ib-acp-ui`. Some packages also expose `npm run install -w <package-name>`.

The script runs `package:vsix` for that workspace and `code --install-extension <vsix> --force`.

## Verify

1. `code --list-extensions --show-versions` shows `publisher.name@x.y.z` matching the bumped `package.json` (`publisher` from `package.json`).
2. Confirm the VSIX path `<package-dir>/<name>-x.y.z.vsix` existed before install.

Tell the user to **reload the VS Code window** (not Cursor) to pick up the new build. Mention any package-specific post-install check from `AGENTS.md` (e.g. running a command to smoke-test).

## Quick reference

| Step | Action                                                           |
| ---- | ---------------------------------------------------------------- |
| 1    | Identify package (`dev/extensions.mjs` / folder under repo root) |
| 2    | Bump patch or minor + CHANGELOG stamp + lock sync                |
| 3    | `node dev/install-local.mjs --package <name>` → **code** only    |
| 4    | Verify listed version; user reloads VS Code                      |
