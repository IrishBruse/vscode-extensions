import type { ChatTranscriptItem } from "../grok/chatTranscript";

/**
 * Host ↔ webview protocol for Grok Build UI (discriminated unions on `type`).
 */

export type WebviewToHostMessage = { type: "ready" } | { type: "send"; text: string };

export type HostToWebviewMessage =
    | { type: "status"; text: string }
    | { type: "user"; text: string }
    | { type: "agent"; text: string }
    | { type: "transcript"; items: ChatTranscriptItem[] }
    | { type: "turnComplete" }
    | { type: "error"; text: string };

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object";
}

function isTranscriptItem(value: unknown): value is ChatTranscriptItem {
    if (!isRecord(value) || typeof value.text !== "string") {
        return false;
    }
    return value.kind === "user" || value.kind === "agent";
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

/**
 * Parses a host message. Used by tests and by the webview copy of this protocol.
 */
export function parseHostToWebviewMessage(raw: unknown): HostToWebviewMessage | undefined {
    if (!isRecord(raw)) {
        return undefined;
    }
    const type = raw.type;
    if (type === "status" && typeof raw.text === "string") {
        return { type: "status", text: raw.text };
    }
    if (type === "user" && typeof raw.text === "string") {
        return { type: "user", text: raw.text };
    }
    if (type === "agent" && typeof raw.text === "string") {
        return { type: "agent", text: raw.text };
    }
    if (type === "transcript" && Array.isArray(raw.items) && raw.items.every(isTranscriptItem)) {
        return { type: "transcript", items: raw.items };
    }
    if (type === "turnComplete") {
        return { type: "turnComplete" };
    }
    if (type === "error" && typeof raw.text === "string") {
        return { type: "error", text: raw.text };
    }
    return undefined;
}
