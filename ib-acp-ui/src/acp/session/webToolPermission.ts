import type * as acp from "@agentclientprotocol/sdk";
import { pickAllowPermissionOption } from "./permissionOptionPick";

function textField(value: unknown): string {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function rawToolName(raw: unknown): string {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
        return "";
    }
    const record = Object.fromEntries(Object.entries(raw));
    return [record.name, record.toolName, record._toolName].map(textField).join(" ");
}

/** True for a web fetch or web search permission. File search and grep stay out. */
export function isWebFetchOrSearchTool(toolCall: acp.ToolCallUpdate): boolean {
    const kind = textField(toolCall.kind).replace(/[_-]+/g, " ");
    const title = textField(toolCall.title);
    const name = textField(toolCall.name).replace(/[_-]+/g, " ");
    const rawName = rawToolName(toolCall.rawInput).replace(/[_-]+/g, " ");
    const label = `${kind} ${title} ${name} ${rawName}`;
    if (kind === "fetch" || kind === "web fetch" || kind === "web search") {
        return true;
    }
    if (/\bweb\s*fetch\b/.test(label) || /\bwebfetch\b/.test(label)) {
        return true;
    }
    if (/\bweb\s*search\b/.test(label) || /\bwebsearch\b/.test(label)) {
        return true;
    }
    return /^fetch\b/.test(title);
}

/** Allow option for an auto-approved web tool. Prefers Allow once. */
export function autoApproveWebToolOption(
    request: acp.RequestPermissionRequest,
): acp.PermissionOption | undefined {
    if (!isWebFetchOrSearchTool(request.toolCall)) {
        return undefined;
    }
    return pickAllowPermissionOption(request);
}
