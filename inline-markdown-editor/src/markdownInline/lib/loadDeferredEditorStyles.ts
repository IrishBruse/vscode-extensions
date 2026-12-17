function waitForStylesheet(link: HTMLLinkElement): Promise<void> {
    return new Promise((resolve) => {
        if (link.sheet != null) {
            resolve();
            return;
        }
        const done = (): void => {
            link.removeEventListener("load", done);
            link.removeEventListener("error", done);
            resolve();
        };
        link.addEventListener("load", done);
        link.addEventListener("error", done);
        if (link.sheet != null) {
            done();
        }
    });
}

/** Load Monaco + preview CSS via the host stylesheet URL; resolves when the sheet is ready. */
export function loadDeferredEditorStyles(): Promise<void> {
    const existing = document.getElementById("inline-md-editor-css");
    if (existing instanceof HTMLLinkElement) {
        return waitForStylesheet(existing);
    }
    const meta = document.querySelector('meta[name="inline-md-style"]');
    if (!(meta instanceof HTMLMetaElement) || meta.content.length === 0) {
        return Promise.resolve();
    }
    const link = document.createElement("link");
    link.id = "inline-md-editor-css";
    link.rel = "stylesheet";
    link.href = meta.content;
    const ready = waitForStylesheet(link);
    document.head.append(link);
    return ready;
}
