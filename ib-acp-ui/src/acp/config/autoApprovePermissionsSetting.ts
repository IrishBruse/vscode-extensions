import { workspace } from "vscode";

const settingKey = "ib-acp-ui.autoApprovePermissions";

/** True when tool permissions are approved without a dialog (plans and user questions still ask). */
export function readAutoApprovePermissions(): boolean {
    return workspace.getConfiguration().get<boolean>(settingKey, false) === true;
}

export { settingKey as autoApprovePermissionsSettingKey };
