/** Load Monaco + preview CSS after the shell is up via the host stylesheet URL. */
export function loadDeferredEditorStyles(): void {
    if (document.getElementById("inline-md-editor-css")) {
        return;
    }
    const meta = document.querySelector('meta[name="inline-md-style"]');
    if (!(meta instanceof HTMLMetaElement) || meta.content.length === 0) {
        return;
    }
    const link = document.createElement("link");
    link.id = "inline-md-editor-css";
    link.rel = "stylesheet";
    link.href = meta.content;
    document.head.append(link);
}
