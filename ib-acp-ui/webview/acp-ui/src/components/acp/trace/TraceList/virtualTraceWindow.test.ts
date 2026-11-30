import { describe, expect, it } from "vite-plus/test";
import {
  virtualTraceAnchorScrollTop,
  virtualTraceTailHeight,
  virtualTraceWindow,
  virtualWindowForRender,
  virtualWindowStillCovers,
} from "./virtualTraceWindow";

const heightAt = (): number => 100;

describe("virtualTraceWindow", () => {
  it("returns an empty window for no rows", () => {
    expect(
      virtualTraceWindow({ count: 0, heightAt, scrollTop: 0, viewportHeight: 200 }),
    ).toEqual({ start: 0, end: 0, paddingTop: 0, paddingBottom: 0 });
  });

  it("keeps the rows that cover the viewport plus overscan", () => {
    const window = virtualTraceWindow({
      count: 50,
      heightAt,
      scrollTop: 2000,
      viewportHeight: 400,
      overscanPx: 200,
    });

    expect(window.start).toBe(18);
    expect(window.end).toBe(26);
    expect(window.paddingTop).toBe(1800);
    expect(window.paddingBottom).toBe(2400);
  });

  it("includes the last row when the viewport is at the bottom", () => {
    const window = virtualTraceWindow({
      count: 50,
      heightAt,
      scrollTop: 4600,
      viewportHeight: 400,
      overscanPx: 200,
    });

    expect(window.end).toBe(50);
    expect(window.paddingBottom).toBe(0);
    expect(window.start).toBe(44);
  });
});

describe("virtualTraceAnchorScrollTop", () => {
  it("uses the tail while the panel is pinned", () => {
    expect(
      virtualTraceAnchorScrollTop({
        pinned: true,
        totalHeight: 5100,
        viewportHeight: 400,
        localScrollTop: 4200,
      }),
    ).toBe(4700);
  });

  it("keeps the local offset when the panel is not pinned", () => {
    expect(
      virtualTraceAnchorScrollTop({
        pinned: false,
        totalHeight: 5100,
        viewportHeight: 400,
        localScrollTop: 800,
      }),
    ).toBe(800);
  });
});

describe("virtualWindowForRender", () => {
  const scrolled = { start: 4, end: 12, paddingTop: 400, paddingBottom: 800 };
  const tail = { start: 40, end: 50, paddingTop: 4000, paddingBottom: 0 };

  it("keeps the scrolled slice when follow is off", () => {
    expect(
      virtualWindowForRender({
        followBottom: false,
        window: scrolled,
        count: 50,
        tailHeight: 800,
        tailWindow: tail,
      }),
    ).toBe(scrolled);
  });

  it("moves to the tail while follow is on and the slice is not the tail", () => {
    expect(
      virtualWindowForRender({
        followBottom: true,
        window: scrolled,
        count: 50,
        tailHeight: 3800,
        tailWindow: tail,
      }),
    ).toBe(tail);
  });
});

describe("virtualWindowStillCovers", () => {
  const window = { start: 10, end: 30, paddingTop: 1000, paddingBottom: 2000 };

  it("keeps the slice while the viewport stays inside the slack", () => {
    expect(
      virtualWindowStillCovers({
        window,
        totalHeight: 5000,
        tailHeight: 2000,
        scrollTop: 1600,
        viewportHeight: 400,
        slackPx: 200,
      }),
    ).toBe(true);
  });

  it("asks for a new slice when the viewport reaches the mounted edge", () => {
    expect(
      virtualWindowStillCovers({
        window,
        totalHeight: 5000,
        tailHeight: 2000,
        scrollTop: 1050,
        viewportHeight: 400,
        slackPx: 200,
      }),
    ).toBe(false);
  });

  it("asks for a new slice when new rows are missing from the tail spacer", () => {
    expect(virtualTraceTailHeight(55, 50, heightAt)).toBe(500);
    expect(
      virtualWindowStillCovers({
        window: { start: 44, end: 50, paddingTop: 4400, paddingBottom: 0 },
        totalHeight: 5500,
        tailHeight: 500,
        scrollTop: 4600,
        viewportHeight: 400,
        slackPx: 200,
      }),
    ).toBe(false);
  });
});
