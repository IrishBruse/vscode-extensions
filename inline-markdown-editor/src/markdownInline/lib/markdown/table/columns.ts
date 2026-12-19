function sum(widths: readonly number[]): number {
    return widths.reduce((total, width) => total + width, 0);
}

function widthAt(widths: readonly number[], index: number): number {
    const width = widths[index];
    return typeof width === "number" ? width : 0;
}

function scaleToRoom(room: number, weights: readonly number[]): number[] {
    if (room <= 0) {
        return weights.map(() => 0);
    }
    const count = weights.length;
    const weightSum = sum(weights);
    const base = room >= count ? 1 : 0;
    const share = room - base * count;
    const scaled = weights.map((width) => base + Math.floor((width * share) / weightSum));
    let leftover = room - sum(scaled);
    const order = weights
        .map((_, index) => index)
        .sort((left, right) => widthAt(weights, right) - widthAt(weights, left) || left - right);
    for (const index of order) {
        if (leftover <= 0) {
            break;
        }
        scaled[index] = widthAt(scaled, index) + 1;
        leftover -= 1;
    }
    return scaled;
}

// Cell text for column measurement.
// `innerText` is empty while Monaco hides an off-screen table (`visibility: hidden`).
export function tableCellMeasureText(cell: { readonly textContent: string | null }): string {
    return (cell.textContent ?? "").replaceAll("\u00a0", " ").replace(/\s+/g, " ").trim();
}

// Widths that fit in the editor.
// The widest column shrinks first, down to its longest word.
// The next widest column shrinks only when the table is still too wide.
// When every longest word still overflows, the columns scale down to the editor.
export function fitColumnWidths(
    maxWidths: readonly number[],
    minWidths: readonly number[],
    available: number,
): number[] {
    if (maxWidths.length === 0) {
        return [];
    }
    const room = Math.max(0, Math.floor(available));
    const sizes = maxWidths.map((width) => Math.max(0, Math.ceil(width)));
    if (sum(sizes) <= room) {
        return sizes;
    }
    const order = sizes
        .map((_, index) => index)
        .sort((left, right) => widthAt(sizes, right) - widthAt(sizes, left) || left - right);
    let deficit = sum(sizes) - room;
    for (const index of order) {
        if (deficit <= 0) {
            break;
        }
        const current = widthAt(sizes, index);
        const floor = Math.min(current, Math.max(0, Math.ceil(widthAt(minWidths, index))));
        const take = Math.min(current - floor, deficit);
        sizes[index] = current - take;
        deficit -= take;
    }
    if (sum(sizes) <= room) {
        return sizes;
    }
    return scaleToRoom(room, sizes);
}
