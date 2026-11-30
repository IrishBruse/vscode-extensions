import { prerenderToNodeStream } from "react-dom/static";
import { createElement } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { AcpUiErrorBoundary } from "./AcpUiErrorBoundary";
import { WebviewFatalError } from "./WebviewFatalError";

describe("AcpUiErrorBoundary", () => {
  it("captures render errors in derived state", () => {
    const error = new Error("render exploded");
    expect(AcpUiErrorBoundary.getDerivedStateFromError(error)).toEqual({ error });
  });

  it("reports the error to the host callback", () => {
    const onError = vi.fn();
    const boundary = new AcpUiErrorBoundary({ onRecover: () => {}, onError, children: null });
    const error = new Error("boom");
    boundary.componentDidCatch(error, { componentStack: "\n    at Throw" });
    expect(onError).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ componentStack: "\n    at Throw" }),
    );
  });
});

describe("WebviewFatalError panel", () => {
  it("renders message, actions, and stack details", async () => {
    const error = new Error("UI loop");
    error.stack = "Error: UI loop\n    at TraceList";
    const { prelude } = await prerenderToNodeStream(
      createElement(WebviewFatalError, {
        error,
        onTryAgain: () => {},
      }),
    );
    const chunks: Buffer[] = [];
    for await (const chunk of prelude) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const html = Buffer.concat(chunks).toString("utf8");
    expect(html).toContain('class="acp-ui-fatal"');
    expect(html).toContain("UI loop");
    expect(html).toContain("Try again");
    expect(html).toContain("Reload webview");
    expect(html).toContain("Technical details");
  });
});