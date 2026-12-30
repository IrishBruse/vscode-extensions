/**
 * Host ↔ webview protocol for Grok Build UI (discriminated unions on `type`).
 */

export type WebviewToHostMessage = { type: "ready" } | { type: "send"; text: string };

export type HostToWebviewMessage =
    | { type: "status"; text: string }
    | { type: "user"; text: string }
    | { type: "agent"; text: string }
    | { type: "turnComplete" }
    | { type: "error"; text: string };

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object";
}

/**
 * Parses an inbound webview postMessage body. Returns undefined when invalid.
 */
export function parseWebviewToHostMessage(raw: unknown): WebviewToHostMessage | undefined {
    if (!isRecord(raw)) {
        return undefined;
    }
    const type = raw.type;
    if (type === "ready") {
        return { type: "ready" };
    }
    if (type === "send" && typeof raw.text === "string") {
        return { type: "send", text: raw.text };
    }
    return undefined;
}
