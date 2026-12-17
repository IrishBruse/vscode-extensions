/**
 * Show the Monaco shell first, then paint inline decorations on the next frame.
 * Keeps `inline-md-booting` from waiting on micromark.
 */
export function beginTwoPhaseOpen(options: {
    readonly fitNow: () => void;
    readonly reveal: () => void;
    readonly refresh: () => void;
    readonly fitContent: () => void;
    readonly nextFrame?: (callback: () => void) => void;
}): void {
    const schedule =
        options.nextFrame ??
        ((callback) => {
            requestAnimationFrame(callback);
        });
    options.fitNow();
    options.reveal();
    schedule(() => {
        options.refresh();
        options.fitContent();
    });
}
