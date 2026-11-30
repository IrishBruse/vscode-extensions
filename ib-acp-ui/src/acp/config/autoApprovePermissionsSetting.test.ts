import { describe, expect, it, vi } from "vite-plus/test";
import {
    autoApprovePermissionsSettingKey,
    readAutoApprovePermissions,
} from "./autoApprovePermissionsSetting";

const configGet = vi.hoisted(() => vi.fn((_key: string, defaultValue: boolean) => defaultValue));

vi.mock("vscode", () => ({
    workspace: {
        getConfiguration: () => ({ get: configGet }),
    },
}));

describe("readAutoApprovePermissions", () => {
    it("defaults to false", () => {
        expect(readAutoApprovePermissions()).toBe(false);
        expect(configGet).toHaveBeenCalledWith(autoApprovePermissionsSettingKey, false);
    });
});
