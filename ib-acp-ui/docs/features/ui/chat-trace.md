# Chat trace

## User facing

The chat trace is the scrolling conversation panel above the composer.
**Chat** and **Debug** float over the bottom-right of that panel.
They do not take a row from the conversation.
Opening a subagent or task puts **Back** in the top-left chrome to return to the parent chat.
Debug replaces the conversation with a run view and hides the composer.
The call list fills the height of the debug view.
The line shows the chat and each subagent.
Each step has a circle that shows the share of its tool kinds.
The panel lists those calls in the same colors.
It shows your messages, streaming agent replies, reasoning thoughts, tool calls, file diffs, terminal output, and TODO lists.
While the panel follows new text, empty space equal to 10% of the panel height stays above the composer.
A long transcript draws only the rows near the screen.
Earlier rows stay in the scroll height, so scrolling up still reaches them.
A thought block uses quieter text.
A thought block does not show fenced code blocks.
The open body shows three lines and stays on the newest text.
You can scroll that window to earlier lines while the text stays the same.
Click a thought heading to hide or show that block.
When a new thought block appears, the previous thought block closes.
It stays open if you have scrolled up and that block is on screen.

Your messages and agent replies render as theme-aware markdown with colored headings, GFM tables, and syntax-highlighted fenced code blocks.
A quote keeps the surrounding background and uses a 5px blue bar on the left.
A quote that starts with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, or `[!CAUTION]` shows that label and a colored bar.
A `mermaid` code block renders as a diagram.
The source stays visible until that diagram is valid.
The copy button on a diagram copies the source.
An image on your message shows as a small thumbnail.
Click the thumbnail to view the image larger.
Transcript text uses the normal foreground color.
A run of thought blocks and tool calls has extra padding so the group stays separate from the reply.
Each code block has a copy button.
Click it to copy that code.
A small tooltip says Copied.

Tool calls appear as one line each while the agent works.
A grep line shows the pattern, the path, and the match count.
Click that line when the result lists the matching lines.
A file path on that line shows the path.
A read of `SKILL.md` shows `Used` and the folder that holds that file, for example `Used writing-for-agents`.
A read of an image shows a small preview of that image.
Click the preview to view the image larger.
A tool path shows the full path.
The path text uses the link color.
A file at the workspace root is a link too.
Hover uses the link hover color.
The full path appears in a tooltip after the pointer rests on the path.
A markdown file path on a tool line opens that file in the editor.
A Fetched line links that URL.
Click it to open the page.
Links in the tool text open the same way.
Click a tool line that has more text to show that text.
A write always shows its diff under the line.
A long diff shows a short window around the edits.
A completed file delete says Deleted.
It does not show a diff under the line.
The tool verb, such as Read, Edited, Deleted, Grepped, or Fetched, is bold.
A delete that is still waiting stays Edited.
A bash command shows the working directory and the elapsed time, then the command under `$`.
For example, `~/foo/bar 2.1s` and then `$ echo test`.
A bash command keeps its line breaks under the `$`.
While that command runs, the directory line shows `Running for 3.8s` and the clock keeps counting.
Its output starts at the left edge.
It has no side bar.
The output uses the composer background with a small corner radius.
A short result shows in that block.
A long result stays closed until you click Show output.
After you open it, Show output stays under the output.
When Show full command and Show output sit together, they share one button.

A TODO list shows the agent plan.
Each item has a mark for pending, in progress, complete, or cancelled.

A markdown link whose target is a subagent id opens that subagent.
Hover a link to see its target.
Right-click a link and choose Copy link to copy that target.
A file link opens that file.
An http link opens outside the chat.

A subagent task shows as its own card.
The card shows the status, the short description, the subagent type, and the prompt.
A running card shows a live timer in the same form as Thinking, such as `Running for 1.2s`.
The card also shows the latest six lines of that subagent as markdown.
The preview uses the card font size and stays six lines tall, so the card height does not change while the text updates.
A nested child shows inside the child that owns it.
Open the card to read that agent's live messages and tool calls, then use Back to return to the parent chat.
A child session from the agent shows the same way, with status Running, Needs action, Idle, Failed, Cancelled, or Unknown.
A long prompt starts collapsed.

While a session loads from the agent, a saved last screen is shown when one exists.
When that load finishes and the agent is idle, Thinking stops.
A thought that was still open gets its elapsed time and stays on Thought.
That time stays when the agent shows the full conversation.
Earlier thought times stay when the chat file has them.
A bash command keeps its elapsed time the same way.
A loading indicator fills the panel only when that cache is empty.
Scrolling up to the top of the saved screen can show a loading overlay that does not change the transcript height.
Older history is applied in one step and the current scroll position is kept.

Adjust **Chat content width (%)** in settings to narrow the transcript and composer column (for example `50` centers a half-width column).

## Implementation

### Trace state and streaming

[chatReducer](../../../webview/acp-ui/src/chatReducer.ts#L541-L787) applies extension messages to trace state.
[createChatStateFromInit](../../../webview/acp-ui/src/chatReducer.ts#L209-L337) seeds the trace from the bootstrap payload.

ACP `session/update` events map in [sessionUpdateToWebviewMessages](../../../src/acp/mapping/sessionUpdateMapping.ts#L1034-L1276):

- `agent_message_chunk` to streaming agent text
- `agent_thought_chunk` to thought blocks
- `user_message_chunk` to user text (including load replay)
- `tool_call` and `tool_call_update` to tool trace items
- `plan` to plan blocks

Edit tools with ACP `diff` content get line-level `diffRows` and the trace always shows that diff.
Cursor multi-line `toolCallId` values are normalized to the first line so pending and completed updates land on the same row.
Permission requests that carry edit diffs also update that row before you approve.

[joinThoughtChunks](../../../webview/acp-ui/src/chatReducer.ts) concatenates consecutive thought chunks without inserting spaces.
Client-measured thought and command durations (and other UI-only fields) are written to the `cache` array in the `.acp` session file.
[thoughtDurationsFromTrace](../../../webview/acp-ui/src/chatReducer.ts#L443-L452) also writes one duration per thought, in order, to `thoughtDurations` on that file.
[bashDurationsFromTrace](../../../webview/acp-ui/src/chatReducer.ts#L652-L665) writes each bash elapsed time to `bashDurations` on that file, keyed by tool call id.
After `session/load` replay, [applyThoughtDurationList](../../../webview/acp-ui/src/chatReducer.ts#L585-L613) copies thought times onto the agent transcript from the start.
[mergeThoughtDurationsFromCache](../../../webview/acp-ui/src/chatReducer.ts#L509-L578) then copies a saved screen time onto the replayed thought with the same text.
[applyBashDurations](../../../webview/acp-ui/src/chatReducer.ts#L688-L709) copies saved bash times by tool call id, including commands that are above the saved screen.
[mergeToolDurationsFromCache](../../../webview/acp-ui/src/chatReducer.ts#L619-L649) copies command durations by `toolCallId` and keeps a saved bash time over a shorter replay clock.

### Trace rendering

[TraceList](../../../webview/acp-ui/src/components/acp/trace/TraceList/TraceList.tsx#L101-L373) walks trace items and picks a presentation by type.

- User and agent text: [AgentMarkdown](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/AgentMarkdown.tsx#L213-L272) with [remark-gfm](https://github.com/remarkjs/remark-gfm).
  [MarkdownLink](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/AgentMarkdown.tsx#L62-L100) puts the target on the anchor, and right-click opens Copy link.
  [CopyCodeButton](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/CopyCodeButton.tsx#L25-L84) copies a code block and shows Copied.
  [onOpenMarkdownLink](../../../webview/acp-ui/src/AcpUiApp.tsx#L532-L547) opens a subagent id through [agentLinkTargetFromHref](../../../webview/acp-ui/src/chatReducer.ts#L1808-L1833), a file path in the editor, or an http link outside the chat.
  Code highlighting uses [renderHighlightedCode](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/codeHighlighting.tsx#L101-L120) with workbench theme colors.
  [blockquote](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/AgentMarkdown.css#L245-L252) uses a 5px blue bar and a transparent background.
  [remarkGithubAlerts](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/githubAlert.ts#L96-L100) marks a GitHub alert quote.
  [MarkdownBlockquote](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/AgentMarkdown.tsx#L164-L185) adds the label, and [agent-markdown-alert](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/AgentMarkdown.css#L254-L309) colors the bar.
  [MarkdownPre](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/AgentMarkdown.tsx#L142-L162) sends a `mermaid` fence to [MermaidDiagram](../../../webview/acp-ui/src/components/acp/trace/AgentMarkdown/MermaidDiagram.tsx#L48-L70).
  [getAcpUiWebviewHtml](../../../src/extension/acpUiWebviewShell.ts#L19-L26) allows inline styles so the diagram SVG can include its rules.
- Thoughts: [AgentThoughtBlock](../../../webview/acp-ui/src/components/acp/trace/AgentThoughtBlock/AgentThoughtBlock.tsx#L59-L111) is a disclosure.
  [omitFencedCodeBlocks](../../../webview/acp-ui/src/components/acp/trace/AgentThoughtBlock/thoughtMarkdown.ts#L2-L20) drops fenced code blocks, including a fence that is still open.
  The heading stays open until it is clicked.
  It says Thinking while the thought is running and Thought once it finishes, with the elapsed time when known.
  The body uses description text, `max-height: 3lh`, and sets `scrollTop` to `scrollHeight` when it opens and on each text change.
  [previousThoughtIndexToCollapse](../../../webview/acp-ui/src/components/acp/trace/TraceList/thoughtCollapse.ts#L12-L30) closes the previous thought when a new one appears.
  The close is skipped when the transcript is scrolled up and that row is on screen.
  [activityGroupRanges](../../../webview/acp-ui/src/components/acp/trace/TraceList/traceActivityGroup.ts#L10-L31) wraps each run of thoughts and tool calls.
  [trace-activity-group](../../../webview/acp-ui/src/components/acp/trace/TraceList/TraceList.css#L91-L96) adds padding around that run.
- TODO lists: [PlanBlock](../../../webview/acp-ui/src/components/acp/trace/PlanBlock/PlanBlock.tsx#L57-L91) draws a mark for pending, in progress, complete, and cancelled.
- Subagent rows: [SubagentBlock](../../../webview/acp-ui/src/components/acp/trace/SubagentBlock/SubagentBlock.tsx#L205-L254) is the card for a Cursor task and for an ACP child session.
  [activityPreview](../../../webview/acp-ui/src/components/acp/trace/SubagentBlock/SubagentBlock.tsx#L41-L78) keeps the latest text, including an open code fence.
  [subagent-block-activity](../../../webview/acp-ui/src/components/acp/trace/SubagentBlock/SubagentBlock.css#L50-L104) renders that text as markdown at the card font size, in a `6lh` window aligned to the bottom.
  [partitionTraceSegments](../../../webview/acp-ui/src/components/acp/trace/TraceList/TraceList.tsx#L55-L88) skips the child row when a task card already owns that session.
  [SubagentFocus](../../../webview/acp-ui/src/components/acp/trace/SubagentFocus/SubagentFocus.tsx#L11-L84) shows the prompt and that subagent.
  [AcpUiApp](../../../webview/acp-ui/src/AcpUiApp.tsx) draws Back in the top-left chrome to return to the parent.
  [messagesForSessionNotification](../../../src/acp/mapping/sessionUpdateMapping.ts#L1529-L1566) keeps child session updates on that child.
- Tools: [ToolCallCompactBlock](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactBlock/ToolCallCompactBlock.tsx#L443-L532).
  [toolCallDetailKind](../../../webview/acp-ui/src/toolCallCompactText.ts#L716-L734) shows a write as a diff, leaves a finished file delete as one line, makes ranged reads with extra text clickable, and leaves whole-file reads as one line.
  [tool-call-compact-verb](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactBlock/ToolCallCompactBlock.css#L100-L103) draws that verb in bold.
  [formatCompactPath](../../../webview/acp-ui/src/toolCallCompactText.ts) shows paths under the agent working directory (`init.workspaceRoot`) as relative paths, including when the agent writes them with `~`.
  [shortPathDisplay](../../../webview/acp-ui/src/toolCallCompactText.ts#L55-L62) links that path, including a file at the workspace root.
  Other paths shorten to `~/…`.
  [imageFromToolFields](../../../src/acp/mapping/sessionUpdateMapping.ts#L129-L134) keeps the image from the tool result.
  When that result has no image, [readWorkspaceImage](../../../src/platform/readWorkspaceImage.ts#L9-L29) reads the file for the preview.
  [CompactImagePreview](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactBlock/ToolCallCompactBlock.tsx#L240-L262) draws the preview on the tool line.
  [skillFolderName](../../../webview/acp-ui/src/toolCallCompactText.ts#L226-L240) names the folder that holds `SKILL.md`.
  [compactToolDetailParts](../../../webview/acp-ui/src/toolCallCompactText.ts#L506-L520) then shows that read as `Used` plus that folder, and the folder still opens the file.
  [isConfirmedFileDeletion](../../../webview/acp-ui/src/toolCallCompactText.ts#L174-L192) labels a finished file removal as Deleted.
  [CompactPathLink](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactBlock/ToolCallCompactBlock.tsx#L48-L168) shows that label and the full path in a workbench-style tooltip.
  The path uses `--vscode-textLink-foreground`.
  Hover and focus use `--vscode-textLink-activeForeground`.
  A markdown `file://` path is decoded by [filesystemPathFromFileUri](../../../src/platform/fileUriPath.ts#L6-L28) and opened with the default text editor by [openWorkspacePathTarget](../../../src/platform/openWorkspacePathTarget.ts#L13-L21), including a plan file outside the workspace.
  [splitHttpUrls](../../../src/platform/httpUrlText.ts#L6-L30) finds web links in that text, and the Fetched URL comes from [compactToolDetailParts](../../../webview/acp-ui/src/toolCallCompactText.ts#L655-L663).
  Clicking either opens the page outside the chat.
  Execute output uses [ToolCallCompactExecuteBlock](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactExecuteBlock/ToolCallCompactExecuteBlock.tsx#L31-L176).
  [tool-call-compact-execute-toggles](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactExecuteBlock/ToolCallCompactExecuteBlock.css#L52-L76) draws Show full command and Show output as one button.
  The working directory and elapsed time sit on the first line.
  [executeWorkingDirectoryLabel](../../../webview/acp-ui/src/toolCallCompactText.ts#L656-L667) shows that directory as `~/…` when it is under the home directory, and uses the workspace folder when the command has no directory.
  The command keeps its line breaks under the `$`.
  [BashRunTimer](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactExecuteBlock/ToolCallCompactExecuteBlock.tsx#L17-L22) counts while the command runs.
  [runningBashStartedAtMs](../../../webview/acp-ui/src/chatReducer.ts#L298-L310) feeds the same clock to the composer.
  [executeOutputPreview](../../../webview/acp-ui/src/toolCallCompactText.ts#L693-L722) keeps a long result closed.
  Show output opens that result in [tool-call-compact-execute-output](../../../webview/acp-ui/src/components/acp/tools/ToolCallCompactExecuteBlock/ToolCallCompactExecuteBlock.css#L84-L95).
  That block uses the composer background, a small corner radius, and no side bar.
  While the result is open, the control stays under the output.
  The directory line shows a compact duration when known (`~/foo/bar 117ms`).
  Summaries come from [toolCallCompactText.ts](../../../webview/acp-ui/src/toolCallCompactText.ts).

[createChatStateFromInit](../../../webview/acp-ui/src/chatReducer.ts#L274-L301) seeds the trace from `init.visibleTrace`.
While that cache is on screen and history is loading, transcript updates go to a side buffer in [chatReducer](../../../webview/acp-ui/src/chatReducer.ts#L631-L634).
When loading ends, the buffer replaces the visible trace in one step ([sessionHistoryLoading](../../../webview/acp-ui/src/chatReducer.ts#L2502-L2563)).
A reconnect while the chat is open uses that same buffer.
[settleOpenThoughts](../../../webview/acp-ui/src/chatReducer.ts#L581-L592) stops an open thought so Thinking does not keep counting after the agent is idle.
[anchoredScrollTop](../../../webview/acp-ui/src/anchoredScroll.ts#L1-L15) keeps the same pixels in view if you have scrolled up.
[virtualTraceWindow](../../../webview/acp-ui/src/components/acp/trace/TraceList/virtualTraceWindow.ts#L15-L52) chooses the rows near the scrollport once the list reaches 40 rows.
[useVirtualTraceWindow](../../../webview/acp-ui/src/components/acp/trace/TraceList/useVirtualTraceWindow.ts#L59-L307) measures those rows and keeps the ones above and below as empty space.
The mounted slice stays in place while the viewport is still inside it, so the scrollbar does not jump on every pixel.
While the panel is following the latest text, that slice moves to the tail so new rows stay on screen.
[virtualWindowForRender](../../../webview/acp-ui/src/components/acp/trace/TraceList/virtualTraceWindow.ts#L117-L135) keeps the slice at the scroll position when you scroll up.
[TraceList](../../../webview/acp-ui/src/components/acp/trace/TraceList/TraceList.tsx#L498-L541) mounts that slice.
[agent-trace-follow-gap](../../../webview/acp-ui/src/AcpUiApp.css#L35-L38) is 10% of the transcript height, so follow-scroll stops above the composer.
[visibleTraceTail](../../../webview/acp-ui/src/visibleTraceTail.ts#L12-L53) chooses the rows that fill the scrollport.
The webview writes them to the session file `cache` when [visibleTraceCacheEpoch](../../../webview/acp-ui/src/chatReducer.ts) bumps at turn end, not on every stream update.
[SessionHistoryLoader](../../../webview/acp-ui/src/components/acp/trace/SessionHistoryLoader/SessionHistoryLoader.tsx#L7-L26) fills the panel only when the cache is empty.
A zero-height overlay is used at the top of a cached screen when you scroll up during load.

### Content width setting

[readContentWidthRatioFromSettings](../../../src/acp/config/contentWidthRatioSetting.ts#L17-L22) reads `ib-acp-ui.contentWidthPercent` as a 0.1 to 1 ratio.
[AcpUiApp](../../../webview/acp-ui/src/AcpUiApp.tsx#L142-L143) applies it via the `--acp-ui-content-width-ratio` CSS variable.

### Markdown theme sync

[resolveMarkdownThemeVariables](../../../src/platform/vscode/resolveMarkdownThemeVariables.ts) resolves workbench colors and token rules for the webview.
[acpUiSessionController](../../../src/extension/acpUiSessionController.ts#L107-L109) reposts theme variables when the color theme changes.
[installAgentMarkdownThemeColors](../../../webview/acp-ui/src/agentMarkdownTheme.ts#L63-L86) applies CSS variables in the webview.
