import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("./resolveActiveRepository", () => ({
    getActiveRepository: vi.fn(),
}));

import { getActiveRepository } from "./resolveActiveRepository";
import { repoRootFromCommandArg, repoRootFromCommandArgSync } from "./repoRootFromCommandArg";

const mockGetActiveRepository = vi.mocked(getActiveRepository);

describe("repoRootFromCommandArgSync", () => {
    it("reads a repository path string", () => {
        expect(repoRootFromCommandArgSync("/repo")).toBe("/repo");
    });

    it("reads repoRoot from a command argument object", () => {
        expect(repoRootFromCommandArgSync({ repoRoot: "/tree-repo" })).toBe("/tree-repo");
    });

    it("reads rootUri from a Source Control repository header", () => {
        expect(repoRootFromCommandArgSync({ rootUri: { fsPath: "/scm-repo" } })).toBe("/scm-repo");
    });

    it("returns undefined when the argument has no repository path", () => {
        expect(repoRootFromCommandArgSync(undefined)).toBeUndefined();
        expect(repoRootFromCommandArgSync({})).toBeUndefined();
    });
});

describe("repoRootFromCommandArg", () => {
    beforeEach(() => {
        mockGetActiveRepository.mockReset();
    });

    it("uses the header repository instead of the active repository", async () => {
        mockGetActiveRepository.mockResolvedValue({
            rootUri: { fsPath: "/active" },
        } as Awaited<ReturnType<typeof getActiveRepository>>);

        await expect(repoRootFromCommandArg({ rootUri: { fsPath: "/scm-repo" } })).resolves.toBe(
            "/scm-repo",
        );
        expect(mockGetActiveRepository).not.toHaveBeenCalled();
    });

    it("falls back to the active repository when the command has no argument", async () => {
        mockGetActiveRepository.mockResolvedValue({
            rootUri: { fsPath: "/active" },
        } as Awaited<ReturnType<typeof getActiveRepository>>);

        await expect(repoRootFromCommandArg(undefined)).resolves.toBe("/active");
    });
});
