import type { AcpRpcNdjsonDirection } from "../acp/ports/rpcNdjsonSink";
import type { AcpUiSessionConfigOption } from "../acp/session/sessionConfigOptions";
import { type AgentTabIndicator, isAgentTabIndicator } from "./agentTabTitle";
import type { AcpUiSessionModelSelection } from "../acp/session/sessionModels";
import {
    type AcpUiBashDuration,
    type AcpUiVisibleTraceItem,
    normalizeBashDurations,
    normalizeThoughtDurations,
    normalizeVisibleTrace,
} from "./visibleTrace";

/** Base64 image attached to a prompt from the composer. */
export type AcpUiPromptImage = {
    data: string;
    mimeType: string;
};

/** Maximum image attachments accepted on one `send` message. */
export const maxPromptImages = 8;

/** Replayable session log events (user submit + post-init extension messages). */
export type AcpUiHistoryReplayEvent =
    | { type: "submit"; body: string }
    | Exclude<ExtensionToWebviewMessage, { type: "init" } | { type: "historyReplay" }>;

/** Plan entry forwarded from an ACP agent plan update. */
export type PlanEntry = {
    content: string;
    status: string;
    priority?: string;
    /** Set on Cursor todo rows so a later `merge` update can match the same item. */
    id?: string;
};

export type TodoEntry = {
    id: string;
    content: string;
    status: "pending" | "in_progress" | "completed" | "cancelled";
};

/** Tool call status forwarded from ACP. */
export type ToolCallStatus = "pending" | "in_progress" | "completed" | "failed";

/** Line-level diff for tool output (git-style presentation in a webview). */
export type ToolCallDiffRow = {
    kind: "removed" | "added" | "context";
    text: string;
    /** 1-based file line. Removed rows use the old file. Added and context rows use the new file. */
    line?: number;
};

/** Slash commands advertised by the agent via `available_commands_update`. */
export type AcpUiSlashCommand = {
    name: string;
    description: string;
    inputHint?: string;
    /** Origin label from the agent (for example user, global, workspace). */
    source?: string;
};

/** How a compact tool path link should open in the workbench. */
export type WorkspacePathOpenTarget = "file" | "auto";

/** One recent chat listed in the empty-chat state, newest first. */
export type AcpUiRecentSession = {
    id: string;
    title: string;
    updatedAt: number;
};

/**
 * Messages sent from a webview (or other UI host) to the extension host.
 */
export type WebviewToExtensionMessage =
    | {
          type: "ready";
          /** Playground dev: composer seed id (`cursor-model`, `opus-model`, ...). */
          demoSeed?: string;
          /** Playground dev: chat replay id (`markdown`, `tools`, ...). */
          demoFixture?: string;
          /** Playground dev: replay the fixture on load (default true when `demoFixture` is set). */
          demoReplay?: boolean;
      }
    | { type: "send"; body: string; images?: AcpUiPromptImage[] }
    | { type: "cancel" }
    | { type: "renameSession"; title: string }
    /** Dispose the current agent session and start a fresh one (same editor / WS connection). */
    | { type: "resetSession" }
    | { type: "setSessionModel"; modelId: string }
    | {
          type: "setSessionConfigOption";
          configId: string;
          value: string | boolean;
      }
    | {
          type: "permissionResponse";
          requestId: string;
          selectedOptionId: string;
      }
    | { type: "permissionResponse"; requestId: string; cancelled: true }
    | {
          type: "cursorAskQuestionResponse";
          requestId: string;
          outcome:
              | {
                    outcome: "answered";
                    answers: Array<{
                        questionId: string;
                        selectedOptionIds: string[];
                        freeformText?: string;
                    }>;
                }
              | { outcome: "skipped"; reason?: string }
              | { outcome: "cancelled" };
      }
    | {
          type: "cursorCreatePlanResponse";
          requestId: string;
          outcome:
              | { outcome: "accepted"; planUri?: string }
              | { outcome: "rejected"; reason?: string }
              | { outcome: "cancelled" };
      }
    /** Write the current plan as `plan.md` and open it in the editor. */
    | { type: "openPlanFile"; requestId: string; name?: string; plan: string }
    /** Persists composer Arrow Up / Down user message history for this session. */
    | { type: "saveHistory"; entries: string[] }
    /** Persists the viewport transcript tail, thought times, and bash times on the session file. */
    | {
          type: "saveVisibleTrace";
          items: AcpUiVisibleTraceItem[];
          thoughtDurations?: number[];
          bashDurations?: AcpUiBashDuration[];
      }
    /** Open a new chat with the default agent (extension host handles creation). */
    | { type: "openNewChat" }
    /** Bind this chat to a different ACP agent while the transcript is still empty. */
    | { type: "setSessionAgent"; agentName: string }
    /** Open an existing chat session by local session id. */
    | { type: "openSession"; sessionId: string }
    /** Hide a chat from the empty-chat recents list. The session file stays. */
    | { type: "dismissRecentSession"; sessionId: string }
    /** Open a workspace path from a compact tool link (`auto` reveals folders, opens files). */
    | {
          type: "openWorkspacePath";
          path: string;
          target?: WorkspacePathOpenTarget;
      }
    /** Open an http(s) markdown link outside the chat. */
    | { type: "openExternalUrl"; url: string }
    /** Editor tab status. `null` restores the chat name. `animate` cycles the generating mark. */
    | {
          type: "tabActivity";
          indicator: AgentTabIndicator | null;
          animate: boolean;
      }
    /** Ask the host to send `clock` ticks while a tenth-of-a-second timer is visible. */
    | { type: "liveClock"; active: boolean }
    /** Report a webview crash or uncaught error for the ACP UI output channel. */
    | {
          type: "webviewError";
          message: string;
          source: "render" | "boot" | "unhandled";
          stack?: string;
      };

/**
 * Messages sent from the extension host to a webview (or other UI host).
 */
export type SubagentWorkState = "running" | "idle" | "requires_action" | "unknown";

/** One MCP server row for the MCP tab. Secrets stay out of `detail`. */
export type AcpUiMcpServerRow = {
    name: string;
    transport: "stdio" | "http" | "sse";
    detail: string;
    source: string;
    forwarded: boolean;
    skipReason?: string;
};

export type ExtensionToWebviewMessage =
    | {
          type: "init";
          sessionId: string;
          title: string;
          workspaceLabel?: string;
          /** Absolute workspace folder path for workspace-relative compact tool labels. */
          workspaceRoot?: string;
          /** Absolute user home directory for compact path labels (`~` substitution). */
          homeDir?: string;
          /** Relative workspace file paths used by `@` autocomplete in the composer. */
          workspaceFiles?: string[];
          agentVersionLabel?: string;
          acpAgentName?: string;
          /** Configured ACP agent (provider) names for the empty-chat provider select. */
          providers?: string[];
          /** Recent chats for `acpAgentName`, newest first (empty-chat recents). */
          recentSessions?: AcpUiRecentSession[];
          /** Optional `--vscode-*` overrides applied on `document.documentElement`. */
          vscodeThemeVariables?: Record<string, string>;
          sessionModels?: AcpUiSessionModelSelection;
          history?: string[];
          /**
           * When true, the session agent is fixed (chosen when the chat was created).
           * The model picker may still change until the first user message in playground mode.
           */
          lockSessionAgent?: boolean;
          /** Cached config options applied on mount before the agent connects. */
          sessionConfigOptionsSeed?: AcpUiSessionConfigOption[];
          /** Hides composer model/config controls (playground demo and screenshots). */
          hideComposerModelControls?: boolean;
          /** True while ACP `session/load` replays conversation history. */
          sessionHistoryLoading?: boolean;
          /** Last on-screen transcript slice, restored before `session/load` finishes. */
          visibleTrace?: AcpUiVisibleTraceItem[];
          /** Client-measured thought times for the whole chat, in thought order. */
          thoughtDurations?: number[];
          /** Client-measured bash elapsed times for the whole chat, keyed by tool call id. */
          bashDurations?: AcpUiBashDuration[];
          /** Fraction of panel width for transcript and composer (1 = full width). */
          contentWidthRatio?: number;
          /** Absolute path of the session NDJSON RPC log file (for copy-to-clipboard in the ACP tab). */
          acpRpcLogPath?: string;
      }
    | {
          type: "contentWidthRatio";
          ratio: number;
      }
    | {
          /** MCP servers read for this chat, including ones the agent did not accept. */
          type: "mcpServers";
          servers: AcpUiMcpServerRow[];
          note?: string;
      }
    | {
          /** Markdown heading and inline-code colors derived from the active theme. */
          type: "vscodeThemeVariables";
          variables: Record<string, string>;
      }
    | {
          type: "sessionModels";
          currentModelId: string;
          availableModels: AcpUiSessionModelSelection["availableModels"];
      }
    | {
          type: "sessionConfigOptions";
          options: AcpUiSessionConfigOption[];
      }
    | {
          /** Clears composer model/config picks while the agent session reconnects. */
          type: "sessionConfigOptionsLoading";
      }
    | {
          /** Shown while ACP `session/load` replays conversation history. */
          type: "sessionHistoryLoading";
          loading: boolean;
      }
    | { type: "appendAgentThought"; text: string; durationMs?: number }
    | { type: "appendAgentText"; text: string }
    | { type: "appendUserText"; text: string }
    | { type: "appendUserImage"; image: AcpUiPromptImage }
    | {
          type: "appendToolCall";
          toolCallId: string;
          title: string;
          kind?: string;
          status?: ToolCallStatus;
          subtitle?: string;
          /** Working directory for an execute tool. */
          cwd?: string;
          /** Task prompt when the tool is a Cursor subagent task. */
          content?: string;
          /** Image the agent read, shown as a small preview on the tool row. */
          image?: AcpUiPromptImage;
          durationMs?: number;
      }
    | {
          type: "updateToolCall";
          toolCallId: string;
          status: ToolCallStatus;
          content?: string;
          subtitle?: string;
          /** Image the agent read, shown as a small preview on the tool row. */
          image?: AcpUiPromptImage;
          /** Working directory for an execute tool. */
          cwd?: string;
          diffRows?: ToolCallDiffRow[];
          /** From ACP `tool_call_update` when the agent omits an initial `tool_call` (e.g. Gemini CLI). */
          kind?: string;
          durationMs?: number;
      }
    | {
          /** Image bytes for a read tool, when they arrive after the tool row. */
          type: "toolImage";
          toolCallId: string;
          image: AcpUiPromptImage;
      }
    | {
          type: "permissionRequest";
          requestId: string;
          toolTitle: string;
          /** Tool kind used to remember Allow always and Reject always. */
          toolKind?: string;
          /** File path, command, or other target for this request. */
          detail?: string;
          /** Short description of the change, such as line counts. */
          summary?: string;
          /** Short diff preview when the agent included the change. */
          diffRows?: ToolCallDiffRow[];
          options: { optionId: string; name: string }[];
      }
    | {
          /** The host already answered this permission. Drop a dialog for the same id. */
          type: "permissionSettled";
          requestId: string;
      }
    | {
          type: "cursorAskQuestionRequest";
          requestId: string;
          title?: string;
          questions: Array<{
              id: string;
              prompt: string;
              options: Array<{ id: string; label: string }>;
              allowMultiple?: boolean;
          }>;
      }
    | {
          type: "cursorCreatePlanRequest";
          requestId: string;
          name?: string;
          overview?: string;
          plan: string;
          todos: TodoEntry[];
          isProject?: boolean;
          phases?: Array<{ name: string; todos: TodoEntry[] }>;
      }
    | {
          type: "cursorUpdateTodos";
          toolCallId: string;
          todos: TodoEntry[];
          merge: boolean;
      }
    | {
          type: "subagentUpdate";
          sessionId: string;
          /** Omitted leaves the field unchanged. Null clears it. */
          title?: string | null;
          description?: string | null;
          state?: SubagentWorkState | null;
          stopReason?: string | null;
          /** Cursor task row this child session belongs to. */
          toolCallId?: string;
          /**
           * Immediate parent when this child is nested under another child.
           * Omitted when the parent is the open chat.
           */
          parentSessionId?: string;
      }
    | {
          type: "subagentActivity";
          sessionId: string;
          event: SubagentActivityEvent;
      }
    | {
          type: "cursorTask";
          toolCallId: string;
          description: string;
          prompt: string;
          subagentType: string;
          model?: string;
          agentId?: string;
          durationMs?: number;
      }
    | {
          type: "cursorGenerateImage";
          toolCallId: string;
          description: string;
          filePath?: string;
          referenceImagePaths?: string[];
      }
    | { type: "slashCommands"; commands: AcpUiSlashCommand[] }
    /** Refreshes the empty-chat recents list for the current agent. */
    | { type: "recentSessions"; sessions: AcpUiRecentSession[] }
    /** Whether the agent advertises image support for `session/prompt` content blocks. */
    | { type: "promptImageSupport"; supported: boolean }
    /**
     * Context window usage.
     * `size` is the window in tokens. Omit it when only a token count is known.
     */
    /** Chat title stored in the `.acp` file. The composer and editor tab use this value. */
    | { type: "sessionTitle"; title: string }
    | { type: "tokenUsage"; used?: number; size?: number }
    /** Host clock sample so a `1.2s` timer can move each tenth of a second. */
    | { type: "clock"; nowMs: number }
    | { type: "appendPlan"; entries: PlanEntry[] }
    | { type: "commandFeedback"; message: string }
    | { type: "turnComplete"; stopReason: string }
    | { type: "error"; message: string; disconnected?: boolean; stalled?: boolean }
    | { type: "agentConnection"; connected: boolean }
    /** Clears the transcript and tool state; sent before the host reconnects the agent session. */
    | { type: "sessionReset" }
    /** Replays persisted session log lines after `init` (custom editor restore). */
    | { type: "historyReplay"; events: AcpUiHistoryReplayEvent[] }
    /** One NDJSON-RPC line for the in-chat ACP protocol view. */
    | {
          type: "acpRpcLine";
          line: string;
          direction: AcpRpcNdjsonDirection;
          agentName?: string;
      }
    /** Switches the transcript panel to chat, debug, or ACP protocol view. */
    | { type: "focusTraceView"; view: "chat" | "debug" | "acp" };

/** Parent-trace messages that also belong inside a child subagent session. */
export type SubagentActivityEvent = Extract<
    ExtensionToWebviewMessage,
    {
        type:
            | "appendAgentText"
            | "appendUserText"
            | "appendUserImage"
            | "appendAgentThought"
            | "appendToolCall"
            | "updateToolCall"
            | "toolImage"
            | "appendPlan";
    }
>;

/**
 * True when `raw` is a non-null object (`typeof null === "object"` is excluded).
 */
export function isPotentiallyExtensionPostMessageData(
    raw: unknown,
): raw is Record<string, unknown> {
    return raw !== null && typeof raw === "object";
}

/**
 * Parses an untrusted image attachment list from a webview `send` message.
 */
export function promptImagesFromUnknown(value: unknown): AcpUiPromptImage[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const out: AcpUiPromptImage[] = [];
    for (const item of value) {
        if (out.length >= maxPromptImages) {
            break;
        }
        if (item === null || typeof item !== "object") {
            continue;
        }
        const row = item as Record<string, unknown>;
        if (typeof row.data !== "string" || row.data.length === 0) {
            continue;
        }
        if (typeof row.mimeType !== "string" || !row.mimeType.startsWith("image/")) {
            continue;
        }
        out.push({ data: row.data, mimeType: row.mimeType });
    }
    return out;
}

/**
 * Parses an untrusted `postMessage` payload from a webview.
 */
export function tryParseWebviewMessage(raw: unknown): WebviewToExtensionMessage | null {
    if (raw === null || typeof raw !== "object") {
        return null;
    }
    const record = raw as Record<string, unknown>;
    const messageType = record.type;
    if (messageType === "ready") {
        const ready: Extract<WebviewToExtensionMessage, { type: "ready" }> = {
            type: "ready",
        };
        if (typeof record.demoSeed === "string" && record.demoSeed.length > 0) {
            ready.demoSeed = record.demoSeed;
        }
        if (typeof record.demoFixture === "string" && record.demoFixture.length > 0) {
            ready.demoFixture = record.demoFixture;
        }
        if (typeof record.demoReplay === "boolean") {
            ready.demoReplay = record.demoReplay;
        }
        return ready;
    }
    if (messageType === "send" && typeof record.body === "string") {
        const images = promptImagesFromUnknown(record.images);
        return { type: "send", body: record.body, ...(images.length > 0 ? { images } : {}) };
    }
    if (messageType === "cancel") {
        return { type: "cancel" };
    }
    if (messageType === "renameSession" && typeof record.title === "string") {
        return { type: "renameSession", title: record.title };
    }
    if (messageType === "resetSession") {
        return { type: "resetSession" };
    }
    if (
        messageType === "setSessionModel" &&
        typeof record.modelId === "string" &&
        record.modelId.length > 0
    ) {
        return { type: "setSessionModel", modelId: record.modelId };
    }
    if (
        messageType === "setSessionConfigOption" &&
        typeof record.configId === "string" &&
        record.configId.length > 0 &&
        (typeof record.value === "string" || typeof record.value === "boolean")
    ) {
        return {
            type: "setSessionConfigOption",
            configId: record.configId,
            value: record.value,
        };
    }
    if (
        messageType === "permissionResponse" &&
        typeof record.requestId === "string" &&
        record.requestId.length > 0
    ) {
        if (record.cancelled === true) {
            return {
                type: "permissionResponse",
                requestId: record.requestId,
                cancelled: true,
            };
        }
        if (typeof record.selectedOptionId === "string" && record.selectedOptionId.length > 0) {
            return {
                type: "permissionResponse",
                requestId: record.requestId,
                selectedOptionId: record.selectedOptionId,
            };
        }
    }
    if (
        messageType === "cursorAskQuestionResponse" &&
        typeof record.requestId === "string" &&
        record.requestId.length > 0 &&
        record.outcome !== undefined &&
        record.outcome !== null &&
        typeof record.outcome === "object"
    ) {
        return {
            type: "cursorAskQuestionResponse",
            requestId: record.requestId,
            outcome: record.outcome as Extract<
                WebviewToExtensionMessage,
                { type: "cursorAskQuestionResponse" }
            >["outcome"],
        };
    }
    if (
        messageType === "cursorCreatePlanResponse" &&
        typeof record.requestId === "string" &&
        record.requestId.length > 0 &&
        record.outcome !== undefined &&
        record.outcome !== null &&
        typeof record.outcome === "object"
    ) {
        return {
            type: "cursorCreatePlanResponse",
            requestId: record.requestId,
            outcome: record.outcome as Extract<
                WebviewToExtensionMessage,
                { type: "cursorCreatePlanResponse" }
            >["outcome"],
        };
    }
    if (
        messageType === "openPlanFile" &&
        typeof record.requestId === "string" &&
        record.requestId.length > 0 &&
        typeof record.plan === "string" &&
        record.plan.length > 0
    ) {
        return {
            type: "openPlanFile",
            requestId: record.requestId,
            plan: record.plan,
            ...(typeof record.name === "string" && record.name.trim().length > 0
                ? { name: record.name }
                : {}),
        };
    }
    if (messageType === "saveHistory" && Array.isArray(record.entries)) {
        const entries: string[] = [];
        for (const item of record.entries) {
            if (typeof item !== "string") {
                continue;
            }
            entries.push(item);
            if (entries.length >= 55) {
                break;
            }
        }
        return { type: "saveHistory", entries };
    }
    if (messageType === "saveVisibleTrace" && Array.isArray(record.items)) {
        const thoughtDurations = Array.isArray(record.thoughtDurations)
            ? normalizeThoughtDurations(record.thoughtDurations)
            : undefined;
        const bashDurations = Array.isArray(record.bashDurations)
            ? normalizeBashDurations(record.bashDurations)
            : undefined;
        return {
            type: "saveVisibleTrace",
            items: normalizeVisibleTrace(record.items),
            ...(thoughtDurations !== undefined ? { thoughtDurations } : {}),
            ...(bashDurations !== undefined ? { bashDurations } : {}),
        };
    }
    if (
        messageType === "setSessionAgent" &&
        typeof record.agentName === "string" &&
        record.agentName.length > 0
    ) {
        return { type: "setSessionAgent", agentName: record.agentName };
    }
    if (
        messageType === "openSession" &&
        typeof record.sessionId === "string" &&
        record.sessionId.length > 0
    ) {
        return { type: "openSession", sessionId: record.sessionId };
    }
    if (
        messageType === "dismissRecentSession" &&
        typeof record.sessionId === "string" &&
        record.sessionId.length > 0
    ) {
        return { type: "dismissRecentSession", sessionId: record.sessionId };
    }
    if (messageType === "openNewChat") {
        return { type: "openNewChat" };
    }
    if (messageType === "liveClock" && typeof record.active === "boolean") {
        return { type: "liveClock", active: record.active };
    }
    if (
        messageType === "webviewError" &&
        typeof record.message === "string" &&
        record.message.trim().length > 0 &&
        (record.source === "render" || record.source === "boot" || record.source === "unhandled")
    ) {
        const stack =
            typeof record.stack === "string" && record.stack.length > 0 ? record.stack : undefined;
        return {
            type: "webviewError",
            message: record.message.trim(),
            source: record.source,
            ...(stack !== undefined ? { stack } : {}),
        };
    }
    if (messageType === "tabActivity") {
        if (record.indicator !== null && !isAgentTabIndicator(record.indicator)) {
            return null;
        }
        return {
            type: "tabActivity",
            indicator: record.indicator === null ? null : record.indicator,
            animate: record.animate !== false,
        };
    }
    if (
        messageType === "openExternalUrl" &&
        typeof record.url === "string" &&
        /^https?:\/\//i.test(record.url)
    ) {
        return { type: "openExternalUrl", url: record.url };
    }
    if (
        messageType === "openWorkspacePath" &&
        typeof record.path === "string" &&
        record.path.trim().length > 0
    ) {
        const target =
            record.target === "auto" || record.target === "file" ? record.target : undefined;
        return {
            type: "openWorkspacePath",
            path: record.path.trim(),
            ...(target !== undefined && target !== "file" ? { target } : {}),
        };
    }
    return null;
}
