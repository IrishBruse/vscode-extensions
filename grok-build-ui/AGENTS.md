# grok-build-ui

Grok-only chat extension.
Keep this package small.

From the monorepo root, prefer `vp -C grok-build-ui <command>`.

Host logic lives under `src/` (`extension.ts` wires activation; `grok/` holds the Grok CLI session; `host/` is the webview panel).

The React webview lives under `webview/`.
Keep modules focused; later we may adopt selected `t3code` features without copying entire stacks.
