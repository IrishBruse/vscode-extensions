/** Title shown before Grok names the chat. */
export const NEW_CHAT_TITLE = "New chat";

const TITLE_LIMIT = 72;

/**
 * Picks the chat title. A Grok session title wins. Otherwise the first line of the prompt is used.
 */
export function chatTitle(sessionTitle: string | null | undefined, prompt?: string): string {
    const named = sessionTitle?.trim() ?? "";
    if (named.length > 0) {
        return clipTitle(named);
    }
    const line = prompt?.trim().split(/\r?\n/, 1)[0]?.trim() ?? "";
    if (line.length > 0) {
        return clipTitle(line);
    }
    return NEW_CHAT_TITLE;
}

function clipTitle(title: string): string {
    if (title.length <= TITLE_LIMIT) {
        return title;
    }
    return `${title.slice(0, TITLE_LIMIT - 1)}…`;
}
