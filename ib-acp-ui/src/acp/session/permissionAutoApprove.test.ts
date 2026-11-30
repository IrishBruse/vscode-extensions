import type * as acp from "@agentclientprotocol/sdk";
import { describe, expect, it } from "vite-plus/test";
import {
    autoApprovePermissionOption,
    isExcludedFromAutoApprovePermission,
} from "./permissionAutoApprove";

const options: acp.PermissionOption[] = [
    { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
    { optionId: "allow-always", name: "Allow always", kind: "allow_always" },
    { optionId: "reject-once", name: "Reject", kind: "reject_once" },
];

function request(toolCall: acp.ToolCallUpdate): acp.RequestPermissionRequest {
    return { sessionId: "sess-1", toolCall, options };
}

describe("autoApprovePermissionOption", () => {
    it("picks Allow once for a shell command", () => {
        const option = autoApprovePermissionOption(
            request({
                toolCallId: "bash-1",
                kind: "execute",
                title: "Run command",
                status: "pending",
            }),
        );
        expect(option?.optionId).toBe("allow-once");
    });

    it("picks Allow once for a file edit", () => {
        const option = autoApprovePermissionOption(
            request({
                toolCallId: "edit-1",
                kind: "edit",
                title: "Write File",
                status: "pending",
            }),
        );
        expect(option?.optionId).toBe("allow-once");
    });

    it("does not auto-approve plan approval permissions", () => {
        expect(
            isExcludedFromAutoApprovePermission({
                toolCallId: "plan-1",
                title: "Create plan",
                status: "pending",
            }),
        ).toBe(true);
        expect(
            autoApprovePermissionOption(
                request({
                    toolCallId: "plan-1",
                    title: "Accept plan",
                    status: "pending",
                }),
            ),
        ).toBeUndefined();
    });

    it("does not auto-approve when there is no allow option", () => {
        expect(
            autoApprovePermissionOption({
                sessionId: "sess-1",
                toolCall: {
                    toolCallId: "run-1",
                    kind: "execute",
                    title: "Run command",
                    status: "pending",
                },
                options: [{ optionId: "reject-once", name: "Reject", kind: "reject_once" }],
            }),
        ).toBeUndefined();
    });
});
