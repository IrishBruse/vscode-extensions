# Herdr reference

[Herdr](https://github.com/herdrdev/herdr) is the design reference for the **Agents** panel — not a runtime dependency.

Refresh the checkout:

```bash
git clone --depth 1 https://github.com/herdrdev/herdr herdr
```

The ib-utilities panel implements a subset of Herdr’s detection in TypeScript:

- Process tree scan for known agent binaries (`detect/processTree.ts`)
- OSC/title rules for Grok and Claude (`detect/statusFromTitle.ts`, from `herdr/src/detect/manifests/`)

Integrated terminals only; no socket API or external `herdr` binary.
