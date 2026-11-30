import { createRoot, type Root } from "react-dom/client";
import { createElement } from "react";
import { WebviewFatalError, type WebviewFatalErrorProps } from "./WebviewFatalError";

let fatalRoot: Root | null = null;

/**
 * Replaces the mount node with the fatal-error panel (boot failures and global errors).
 */
export function showWebviewFatalError(mount: HTMLElement, props: WebviewFatalErrorProps): void {
  fatalRoot?.unmount();
  mount.replaceChildren();
  mount.className = "root agent-root";
  fatalRoot = createRoot(mount);
  fatalRoot.render(createElement(WebviewFatalError, props));
}