export type DocumentReplaceKind =
    | { readonly kind: "append"; readonly suffix: string }
    | { readonly kind: "replace" };

/** Prefer a suffix insert when the host grows a fast-open prefix into the full file. */
export function documentReplaceKind(current: string, next: string): DocumentReplaceKind {
    if (current.length > 0 && current.length < next.length && next.startsWith(current)) {
        return { kind: "append", suffix: next.slice(current.length) };
    }
    return { kind: "replace" };
}
