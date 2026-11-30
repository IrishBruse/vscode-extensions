import type * as acp from "@agentclientprotocol/sdk";

function optionLooksLikeAllowOnce(option: acp.PermissionOption): boolean {
    if (option.kind === "allow_once") {
        return true;
    }
    const id = option.optionId.trim().toLowerCase();
    const name = option.name.trim().toLowerCase();
    const allow = id.includes("allow") || name.includes("allow");
    const always = id.includes("always") || name.includes("always");
    return allow && !always && !id.includes("reject") && !name.includes("reject");
}

function optionLooksLikeAllowAlways(option: acp.PermissionOption): boolean {
    if (option.kind === "allow_always") {
        return true;
    }
    const id = option.optionId.trim().toLowerCase();
    const name = option.name.trim().toLowerCase();
    return (
        ((id.includes("allow") && id.includes("always")) || name === "allow always") &&
        !id.includes("reject") &&
        !name.includes("reject")
    );
}

/** Prefer Allow once; fall back to Allow always when that is the only allow option. */
export function pickAllowPermissionOption(
    request: acp.RequestPermissionRequest,
): acp.PermissionOption | undefined {
    return (
        request.options.find(optionLooksLikeAllowOnce) ??
        request.options.find(optionLooksLikeAllowAlways)
    );
}
