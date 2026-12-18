export function formatIdleDuration(ms: number): string {
    if (ms < 0) {
        return "";
    }
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) {
        return `${seconds}s`;
    }
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) {
        return `${minutes}m`;
    }
    const hours = Math.floor(minutes / 60);
    const remMinutes = minutes % 60;
    if (remMinutes === 0) {
        return `${hours}h`;
    }
    return `${hours}h ${remMinutes}m`;
}
