import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  virtualTraceAnchorScrollTop,
  virtualTraceFallbackViewportPx,
  virtualTraceOverscanPx,
  virtualTraceTailHeight,
  virtualTraceTotalHeight,
  virtualTraceWindow,
  virtualWindowForRender,
  virtualWindowStillCovers,
  type VirtualTraceWindow,
} from "./virtualTraceWindow";

const pinnedSlackPx = 48;
const retainSlackPx = Math.floor(virtualTraceOverscanPx / 3);

function marginBoxHeight(node: HTMLElement): number {
  const style = getComputedStyle(node);
  const marginTop = Number.parseFloat(style.marginTop);
  const marginBottom = Number.parseFloat(style.marginBottom);
  return (
    node.offsetHeight +
    (Number.isFinite(marginTop) ? marginTop : 0) +
    (Number.isFinite(marginBottom) ? marginBottom : 0)
  );
}

function localScrollTop(scroll: HTMLElement, container: HTMLElement): number {
  const top =
    container.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
  return scroll.scrollTop - top;
}

function scrollIsPinned(scroll: HTMLElement): boolean {
  return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= pinnedSlackPx;
}

function sameWindow(left: VirtualTraceWindow, right: VirtualTraceWindow): boolean {
  return (
    left.start === right.start &&
    left.end === right.end &&
    left.paddingTop === right.paddingTop &&
    left.paddingBottom === right.paddingBottom
  );
}

function heightFor(
  index: number,
  heights: ReadonlyMap<number, number>,
  estimateAt: (index: number) => number,
): number {
  return heights.get(index) ?? estimateAt(index);
}

/**
 * Mounts only the trace rows near the scrollport once the list is long.
 * Short lists keep every row.
 * The mounted slice stays put while the viewport is still inside it, so the scrollbar does not jump on every pixel.
 */
export function useVirtualTraceWindow(args: {
  enabled: boolean;
  count: number;
  estimateAt: (index: number) => number;
  scrollRef: RefObject<HTMLElement | null>;
  historyCommit: number;
  followBottom: boolean;
  /** Live follow flag. Scroll handling updates this before the next render. */
  followBottomRef?: RefObject<boolean>;
}): { containerRef: (node: HTMLDivElement | null) => void; window: VirtualTraceWindow | null } {
  const { enabled, count, estimateAt, scrollRef, historyCommit, followBottom, followBottomRef } = args;
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [window, setWindow] = useState<VirtualTraceWindow | null>(null);
  const heightsRef = useRef(new Map<number, number>());
  const commitRef = useRef(historyCommit);
  const estimateAtRef = useRef(estimateAt);
  const selfAdjustRef = useRef(false);
  estimateAtRef.current = estimateAt;
  if (commitRef.current !== historyCommit) {
    commitRef.current = historyCommit;
    heightsRef.current = new Map();
  }

  const heightAt = (index: number): number =>
    heightFor(index, heightsRef.current, estimateAtRef.current);

  useLayoutEffect(() => {
    if (!enabled || container === null) {
      return;
    }
    const scroll = scrollRef.current;
    if (scroll === null) {
      return;
    }

    let frame = 0;
    let measuring = false;
    let pendingHeightsChanged = false;
    const followingNow = (): boolean =>
      followBottomRef !== undefined ? followBottomRef.current : followBottom;
    const heightAtNow = (index: number): number =>
      heightFor(index, heightsRef.current, estimateAtRef.current);

    const publish = (heightsChanged: boolean): void => {
      const currentScroll = scrollRef.current;
      if (currentScroll === null) {
        return;
      }
      const viewport = currentScroll.clientHeight;
      if (viewport <= 0) {
        return;
      }
      const total = virtualTraceTotalHeight(count, heightAtNow);
      const pinned = followingNow() || scrollIsPinned(currentScroll);
      const scrollTop = virtualTraceAnchorScrollTop({
        pinned,
        totalHeight: total,
        viewportHeight: viewport,
        localScrollTop: localScrollTop(currentScroll, container),
      });
      const next = virtualTraceWindow({
        count,
        heightAt: heightAtNow,
        scrollTop,
        viewportHeight: viewport,
      });
      setWindow((current) => {
        if (
          !pinned &&
          !heightsChanged &&
          current !== null &&
          virtualWindowStillCovers({
            window: current,
            totalHeight: total,
            tailHeight: virtualTraceTailHeight(count, current.end, heightAtNow),
            scrollTop,
            viewportHeight: viewport,
            slackPx: retainSlackPx,
          })
        ) {
          return current;
        }
        if (current !== null && sameWindow(current, next)) {
          return current;
        }
        return next;
      });
    };

    const schedule = (heightsChanged: boolean): void => {
      pendingHeightsChanged = pendingHeightsChanged || heightsChanged;
      if (frame !== 0) {
        return;
      }
      frame = requestAnimationFrame(() => {
        frame = 0;
        const nextHeightsChanged = pendingHeightsChanged;
        pendingHeightsChanged = false;
        publish(nextHeightsChanged);
      });
    };

    const measureRows = (): boolean => {
      const currentScroll = scrollRef.current;
      if (currentScroll === null) {
        return false;
      }
      const local = localScrollTop(currentScroll, container);
      const pinned = followingNow() || scrollIsPinned(currentScroll);
      let deltaAbove = 0;
      let changed = false;
      for (const child of container.children) {
        if (!(child instanceof HTMLElement)) {
          continue;
        }
        const index = Number(child.dataset.virtualIndex);
        if (!Number.isInteger(index)) {
          continue;
        }
        const nextHeight = marginBoxHeight(child);
        const previousHeight = heightAtNow(index);
        if (nextHeight === previousHeight) {
          continue;
        }
        let top = 0;
        for (let cursor = 0; cursor < index; cursor++) {
          top += heightAtNow(cursor);
        }
        heightsRef.current.set(index, nextHeight);
        changed = true;
        if (!pinned && top + previousHeight <= local) {
          deltaAbove += nextHeight - previousHeight;
        }
      }
      if (deltaAbove !== 0) {
        selfAdjustRef.current = true;
        currentScroll.dataset.traceScrollAdjust = "1";
        currentScroll.scrollTop += deltaAbove;
        delete currentScroll.dataset.traceScrollAdjust;
        selfAdjustRef.current = false;
      }
      return changed;
    };

    const measureAndPublish = (): void => {
      if (measuring) {
        return;
      }
      measuring = true;
      const changed = measureRows();
      measuring = false;
      publish(changed);
    };

    const rowObserver = new ResizeObserver(() => {
      measureAndPublish();
    });
    const observeChildren = (): void => {
      rowObserver.disconnect();
      for (const child of container.children) {
        if (child instanceof HTMLElement) {
          rowObserver.observe(child);
        }
      }
    };
    observeChildren();
    const childList = new MutationObserver(() => {
      observeChildren();
      measureAndPublish();
    });
    childList.observe(container, { childList: true });

    const scrollObserver = new ResizeObserver(() => {
      schedule(false);
    });
    scrollObserver.observe(scroll);
    const onScroll = (): void => {
      if (selfAdjustRef.current) {
        return;
      }
      schedule(false);
    };
    scroll.addEventListener("scroll", onScroll, { passive: true });
    measureAndPublish();

    return () => {
      if (frame !== 0) {
        cancelAnimationFrame(frame);
      }
      rowObserver.disconnect();
      childList.disconnect();
      scrollObserver.disconnect();
      scroll.removeEventListener("scroll", onScroll);
    };
  }, [container, count, enabled, followBottom, followBottomRef, historyCommit, scrollRef]);

  useLayoutEffect(() => {
    if (!enabled) {
      return;
    }
    const scroll = scrollRef.current;
    if (scroll === null) {
      return;
    }
    const follow = followBottomRef !== undefined ? followBottomRef.current : followBottom;
    if (!follow) {
      return;
    }
    const next = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
    if (scroll.scrollTop === next) {
      return;
    }
    scroll.dataset.traceScrollAdjust = "1";
    scroll.scrollTop = next;
    delete scroll.dataset.traceScrollAdjust;
  }, [enabled, followBottom, followBottomRef, scrollRef, window]);

  if (!enabled) {
    return { containerRef: setContainer, window: null };
  }
  const viewport = virtualTraceFallbackViewportPx;
  const total = virtualTraceTotalHeight(count, heightAt);
  const followTailNow = followBottomRef !== undefined ? followBottomRef.current : followBottom;
  const tailWindow = virtualTraceWindow({
    count,
    heightAt,
    scrollTop: virtualTraceAnchorScrollTop({
      pinned: followTailNow,
      totalHeight: total,
      viewportHeight: viewport,
      localScrollTop: 0,
    }),
    viewportHeight: viewport,
  });
  if (window !== null && window.end <= count && commitRef.current === historyCommit) {
    return {
      containerRef: setContainer,
      window: virtualWindowForRender({
        followBottom: followTailNow,
        window,
        count,
        tailHeight: virtualTraceTailHeight(count, window.end, heightAt),
        tailWindow,
      }),
    };
  }
  return { containerRef: setContainer, window: tailWindow };
}
