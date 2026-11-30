/** Rows below this count stay fully mounted. */
export const virtualTraceMinRows = 40;

export const virtualTraceOverscanPx = 800;

export const virtualTraceFallbackViewportPx = 640;

export type VirtualTraceWindow = {
  start: number;
  end: number;
  paddingTop: number;
  paddingBottom: number;
};

export function virtualTraceWindow(input: {
  count: number;
  heightAt: (index: number) => number;
  scrollTop: number;
  viewportHeight: number;
  overscanPx?: number;
}): VirtualTraceWindow {
  const count = input.count;
  if (count <= 0) {
    return { start: 0, end: 0, paddingTop: 0, paddingBottom: 0 };
  }
  const overscan = input.overscanPx ?? virtualTraceOverscanPx;
  const offsets: number[] = [0];
  for (let index = 0; index < count; index++) {
    const height = input.heightAt(index);
    offsets.push(offsets[index]! + (height > 0 ? height : 0));
  }
  const total = offsets[count]!;
  const viewStart = Math.max(0, input.scrollTop - overscan);
  const viewEnd = input.scrollTop + Math.max(input.viewportHeight, 0) + overscan;
  let start = 0;
  while (start < count && offsets[start + 1]! <= viewStart) {
    start += 1;
  }
  let end = start;
  while (end < count && offsets[end]! < viewEnd) {
    end += 1;
  }
  if (end <= start) {
    end = Math.min(count, start + 1);
  }
  return {
    start,
    end,
    paddingTop: offsets[start]!,
    paddingBottom: Math.max(0, total - offsets[end]!),
  };
}

/** Height of rows at and after `end`. A mismatch with `paddingBottom` means the slice is stale. */
export function virtualTraceTailHeight(
  count: number,
  end: number,
  heightAt: (index: number) => number,
): number {
  let tail = 0;
  const start = Math.max(0, Math.min(end, count));
  for (let index = start; index < count; index++) {
    const height = heightAt(index);
    if (height > 0) {
      tail += height;
    }
  }
  return tail;
}

/**
 * Scroll offset used to choose the mounted slice.
 * While the panel is pinned, that offset is the tail, even if the scrollport has not moved yet.
 * A scroll away from the bottom uses the real offset, even if an older follow flag is still set.
 */
export function virtualTraceAnchorScrollTop(input: {
  pinned: boolean;
  totalHeight: number;
  viewportHeight: number;
  localScrollTop: number;
}): number {
  if (input.pinned) {
    return Math.max(0, input.totalHeight - input.viewportHeight);
  }
  return input.localScrollTop;
}

/** True when the viewport still sits inside the mounted slice, so scrolling can keep that slice. */
export function virtualWindowStillCovers(input: {
  window: VirtualTraceWindow;
  totalHeight: number;
  tailHeight: number;
  scrollTop: number;
  viewportHeight: number;
  slackPx: number;
}): boolean {
  if (Math.abs(input.tailHeight - input.window.paddingBottom) > 1) {
    return false;
  }
  const mountedStart = input.window.paddingTop;
  const mountedEnd = input.totalHeight - input.tailHeight;
  const slack = input.slackPx;
  if (mountedEnd - mountedStart <= input.viewportHeight + slack * 2) {
    return false;
  }
  return (
    input.scrollTop >= mountedStart + slack &&
    input.scrollTop + input.viewportHeight <= mountedEnd - slack
  );
}

/**
 * The slice to paint.
 * Follow mode keeps the tail.
 * A scroll upward keeps the slice at that offset, including when its tail spacer is stale.
 */
export function virtualWindowForRender(input: {
  followBottom: boolean;
  window: VirtualTraceWindow;
  count: number;
  tailHeight: number;
  tailWindow: VirtualTraceWindow;
}): VirtualTraceWindow {
  const tailMatches = Math.abs(input.tailHeight - input.window.paddingBottom) <= 1;
  if (!input.followBottom) {
    if (tailMatches) {
      return input.window;
    }
    return { ...input.window, paddingBottom: input.tailHeight };
  }
  if (input.window.end === input.count && tailMatches) {
    return input.window;
  }
  return input.tailWindow;
}

export function virtualTraceTotalHeight(
  count: number,
  heightAt: (index: number) => number,
): number {
  let total = 0;
  for (let index = 0; index < count; index++) {
    const height = heightAt(index);
    if (height > 0) {
      total += height;
    }
  }
  return total;
}
