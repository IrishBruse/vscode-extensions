import type { HostToWebviewMessage } from "./protocol";
import { parseHostToWebviewMessage } from "./protocol";

const vscode = acquireVsCodeApi();

export function postReady(): void {
  vscode.postMessage({ type: "ready" });
}

export function postSend(text: string): void {
  vscode.postMessage({ type: "send", text });
}

export function subscribeHostMessages(handler: (message: HostToWebviewMessage) => void): () => void {
  const listener = (event: MessageEvent) => {
    const message = parseHostToWebviewMessage(event.data);
    if (message !== undefined) {
      handler(message);
    }
  };
  window.addEventListener("message", listener);
  return () => {
    window.removeEventListener("message", listener);
  };
}