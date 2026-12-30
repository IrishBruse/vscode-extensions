/**
 * Formats a session timestamp as a short age for the Agents list.
 */
export function formatSessionAge(updatedAt: string | undefined, nowMs: number): string {
    if (updatedAt === undefined) {
        return "";
    }
    const then = Date.parse(updatedAt);
    if (Number.isNaN(then)) {
        return "";
    }
    const minutes = Math.floor(Math.max(0, nowMs - then) / 60000);
    if (minutes < 1) {
        return "now";
    }
    if (minutes < 60) {
        return `${minutes}m`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 48) {
        return `${hours}h`;
    }
    return `${Math.floor(hours / 24)}d`;
}
