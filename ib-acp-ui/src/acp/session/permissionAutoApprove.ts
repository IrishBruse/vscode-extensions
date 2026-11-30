import type * as acp from "@agentclientprotocol/sdk";
import { pickAllowPermissionOption } from "./permissionOptionPick";

function permissionLabel(toolCall: acp.ToolCallUpdate): string {
    const kind =
        typeof toolCall.kind === "string"
            ? toolCall.kind.trim().toLowerCase().replace(/[_-]+/g, " ")
            : "";
    const title = typeof toolCall.title === "string" ? toolCall.title.trim().toLowerCase() : "";
    const name =
        typeof toolCall.name === "string"
            ? toolCall.name.trim().toLowerCase().replace(/[_-]+/g, " ")
            : "";
    return `${kind} ${title} ${name}`;
}

/**
 * Plan and user-question flows use separate UI.
 * Permission rows that look like plan approval still stay manual.
 */
export function isExcludedFromAutoApprovePermission(toolCall: acp.ToolCallUpdate): boolean {
    const label = permissionLabel(toolCall);
    if (/\b(create\s+plan|plan\s+approval|accept\s+plan|review\s+plan)\b/.test(label)) {
        return true;
    }
    if (/\b(ask\s+question|user\s+question)\b/.test(label)) {
        return true;
    }
    return false;
}

/** Allow option for a tool permission when auto-approve-all is enabled. */
export function autoApprovePermissionOption(
    request: acp.RequestPermissionRequest,
): acp.PermissionOption | undefined {
    if (isExcludedFromAutoApprovePermission(request.toolCall)) {
        return undefined;
    }
    return pickAllowPermissionOption(request);
}
