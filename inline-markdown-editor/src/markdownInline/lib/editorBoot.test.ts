import { describe, expect, it } from "vite-plus/test";
import { beginTwoPhaseOpen } from "./editorBoot";

describe("beginTwoPhaseOpen", () => {
    it("fits and reveals before the deferred refresh", () => {
        const steps: string[] = [];
        const queued: Array<() => void> = [];
        beginTwoPhaseOpen({
            fitNow: () => {
                steps.push("fitNow");
            },
            reveal: () => {
                steps.push("reveal");
            },
            refresh: () => {
                steps.push("refresh");
            },
            fitContent: () => {
                steps.push("fitContent");
            },
            nextFrame: (callback) => {
                queued.push(callback);
            },
        });
        expect(steps).toEqual(["fitNow", "reveal"]);
        expect(queued).toHaveLength(1);
        queued[0]?.();
        expect(steps).toEqual(["fitNow", "reveal", "refresh", "fitContent"]);
    });
});
