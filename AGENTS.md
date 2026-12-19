# VS Code Extensions Monorepo

Package manager is npm workspaces.

Shared tooling lives at the repo root (`vite.config.ts`, `tsconfig.base.json`, common `devDependencies`).
Package `vite.config.ts` files keep only pack and test settings.
Do not re-add `vite-plus`, `typescript`, `@types/vscode`, or `@vscode/vsce` inside packages.

## Changelog

Keep each package `CHANGELOG.md` `## Unreleased` section current with user-facing feature work.
Skip development-only changes (tooling, tests, refactors, agent/docs churn).
One short bullet per theme.
Use **Add** / **Fix** / **Remove** / **Change**.
Release moves Unreleased into the stamped version.

## Packages are deep modules

See each extension's `AGENTS.md` before changing it.
