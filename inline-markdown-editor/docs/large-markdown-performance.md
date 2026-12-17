# Large Markdown performance

This note is for `inline-markdown-editor/docs/tests/markdown/large/reltio-docs.md` in the playground.
Open [the large fixture](http://localhost:5175/?fixture=large%2Freltio-docs.md).

## Large-document path

`fullPaintLineLimit` is 2,000 lines.
Files above that limit use the large-document path.
That path sets Monaco wrap to `simple`, turns off variable line heights, and sets `stopRenderingLineAfter` to 10,000.
The editor always scrolls with the Monaco vertical scrollbar.

Inline decorations parse only the visible paint window (plus margin), not the full file.
Unclosed fences and long tables may grow that window, but growth stops after `parseExpandMaxExtraLines` (4,000) extra lines.
`cachedScopes` keeps line starts for the current model version so each window does not rescan the full string.
A call without a paint `need` still windows a large file to the head paint margin instead of running full micromark.

## Fast open then full body

The VS Code host may boot with a 64 KiB text prefix, then post the full document.
When the full text starts with the current model value, `setDocument` appends the suffix with a Monaco edit.
That avoids a second full `setValue` line-break rebuild after the prefix model.
A non-prefix rewrite still uses `setValue`.

## Stylesheet

The webview HTML ships only critical shell CSS.
The full `editor.css` (Monaco plus preview rules) loads after Monaco mounts, so stylesheet parse stays off the first paint path.

## What still costs

The first Monaco model build for a full replace (no prefix append) still builds line breaks for every line.
Parsing `editor.js` still dominates cold open.
Table HTML in the paint window can still add a long task when a large table is visible.
Scroll with a warm scope cache stays out of full-document micromark.

## Repeat

Start the playground.
Open the fixture URL above.
Start `agent-browser profiler` before the action you want to measure.
Stop the profiler after that action.
Scroll the Monaco vertical scrollbar when the file has more than 2,000 lines.
