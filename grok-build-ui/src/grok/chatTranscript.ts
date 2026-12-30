/**
 * User and agent rows shown in a Grok chat transcript.
 */

export type ChatTranscriptItem = { kind: "user"; text: string } | { kind: "agent"; text: string };

/**
 * Appends a text chunk, merging it into the previous row when the speaker is the same.
 */
export function appendTranscriptChunk(
    items: readonly ChatTranscriptItem[],
    chunk: ChatTranscriptItem,
): ChatTranscriptItem[] {
    if (chunk.text.length === 0) {
        return [...items];
    }
    const last = items[items.length - 1];
    if (last !== undefined && last.kind === chunk.kind) {
        const merged = [...items];
        merged[merged.length - 1] = { kind: last.kind, text: last.text + chunk.text };
        return merged;
    }
    return [...items, chunk];
}
