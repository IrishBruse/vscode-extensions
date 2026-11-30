import type {
  AcpUiHistoryReplayEvent,
  ExtensionToWebviewMessage,
} from "../../../src/protocol/extensionHostMessages";
import "./global.css";
import "./boot.css";
import type { ChatState, ExtensionMessageAfterInit, InitPayload } from "./chatReducer";
import { createVsCodeAcpUiHost } from "./host";
import { bindLiveClockTransport, publishHostClock } from "./liveClock";
import type { ChatView, WebviewErrorReport } from "./ui";
import { formatUnknownError } from "./webviewFatalError/formatUnknownError";

function isInitPayload(message: ExtensionToWebviewMessage): message is InitPayload {
  return message.type === "init";
}

const mount = document.getElementById("root");
if (!mount) {
  throw new Error("Missing #root");
}

mount.classList.add("root", "agent-root");
if (mount.querySelector(".acp-ui-boot") === null) {
  const bootLine = document.createElement("div");
  bootLine.className = "acp-ui-boot";
  const bootSpinner = document.createElement("div");
  bootSpinner.className = "acp-ui-boot__spinner";
  bootSpinner.setAttribute("aria-hidden", "true");
  const bootText = document.createElement("span");
  bootText.textContent = "Connecting...";
  bootLine.append(bootSpinner, bootText);
  mount.appendChild(bootLine);
}

const host = createVsCodeAcpUiHost();
let view: ChatView | null = null;
let mountPromise: Promise<void> | null = null;
let initReceived = false;
let pendingInit: InitPayload | null = null;
let pendingHistory: AcpUiHistoryReplayEvent[] | undefined;
let pendingSessionHistoryLoading = false;
let fatalErrorVisible = false;
const pendingExtensionMessages: ExtensionMessageAfterInit[] = [];

function reportWebviewError(report: WebviewErrorReport): void {
  host.post({
    type: "webviewError",
    message: report.message,
    source: report.source,
    ...(report.stack !== undefined ? { stack: report.stack } : {}),
  });
}

async function showFatalWebviewError(
  error: unknown,
  source: WebviewErrorReport["source"],
  title?: string,
): Promise<void> {
  const formatted = formatUnknownError(error);
  reportWebviewError({
    message: formatted.message,
    ...(formatted.stack !== undefined ? { stack: formatted.stack } : {}),
    source,
  });
  console.error(error);
  fatalErrorVisible = true;
  view = null;
  mountPromise = null;
  const { showWebviewFatalError } = await import("./webviewFatalError/showWebviewFatalError");
  showWebviewFatalError(mount as HTMLElement, {
    error,
    ...(title !== undefined ? { title } : {}),
    onTryAgain: () => {
      fatalErrorVisible = false;
      showBootUi();
      if (pendingInit !== null) {
        tryMountView();
      }
    },
  });
}

function showBootUi(): void {
  mount!.replaceChildren();
  mount!.classList.add("root", "agent-root");
  if (mount!.querySelector(".acp-ui-boot") === null) {
    const bootLine = document.createElement("div");
    bootLine.className = "acp-ui-boot";
    const bootSpinner = document.createElement("div");
    bootSpinner.className = "acp-ui-boot__spinner";
    bootSpinner.setAttribute("aria-hidden", "true");
    const bootText = document.createElement("span");
    bootText.textContent = "Connecting...";
    bootLine.append(bootSpinner, bootText);
    mount!.appendChild(bootLine);
  }
}

function flushPendingExtensionMessages(): void {
  if (view === null) {
    return;
  }
  for (const message of pendingExtensionMessages) {
    view.handleMessage(message);
  }
  pendingExtensionMessages.length = 0;
}

function applyPendingSessionHistoryLoading(state: ChatState): ChatState {
  if (!pendingSessionHistoryLoading) {
    return state;
  }
  return {
    ...state,
    sessionHistoryLoading: true,
    viewportCacheActive: state.trace.length > 0 || state.viewportCacheActive,
  };
}

function tryMountView(): void {
  if (view !== null || pendingInit === null || mountPromise !== null) {
    return;
  }
  initReceived = true;
  clearTimeout(initRetryTimer);
  mountPromise = mountView().catch((error: unknown) => {
    mountPromise = null;
    initReceived = false;
    void showFatalWebviewError(error, "boot", "Chat UI failed to start");
  });
}

async function mountView(): Promise<void> {
  const init = pendingInit;
  if (init === null) {
    return;
  }
  const [
    { mountChatView },
    { createChatStateFromInit, replayChatState },
    { setCompactToolPathHome, setCompactToolWorkspaceRoot },
  ] = await Promise.all([import("./ui"), import("./chatReducer"), import("./toolCallCompactText")]);
  if (view !== null || pendingInit === null) {
    return;
  }
  if (init.homeDir !== undefined && init.homeDir.length > 0) {
    setCompactToolPathHome(init.homeDir);
  }
  if (init.workspaceRoot !== undefined && init.workspaceRoot.length > 0) {
    setCompactToolWorkspaceRoot(init.workspaceRoot);
  }
  const initialChatState =
    pendingHistory !== undefined && pendingHistory.length > 0
      ? applyPendingSessionHistoryLoading(replayChatState(init, pendingHistory))
      : applyPendingSessionHistoryLoading(createChatStateFromInit(init));
  view = mountChatView(
    mount as HTMLElement,
    init,
    (body, images) => {
      host.post({ type: "send", body, ...(images !== undefined && images.length > 0 ? { images } : {}) });
    },
    () => {
      host.post({ type: "cancel" });
    },
    (title) => {
      host.post({ type: "renameSession", title });
    },
    () => {
      host.post({ type: "resetSession" });
    },
    (modelId) => {
      host.post({ type: "setSessionModel", modelId });
    },
    (configId, value) => {
      host.post({ type: "setSessionConfigOption", configId, value });
    },
    (entries) => {
      host.post({ type: "saveHistory", entries });
    },
    (payload) => {
      host.post({ type: "permissionResponse", ...payload });
    },
    (payload) => {
      host.post({ type: "cursorAskQuestionResponse", ...payload });
    },
    (payload) => {
      host.post({ type: "cursorCreatePlanResponse", ...payload });
    },
    initialChatState,
    () => {
      host.post({ type: "openNewChat" });
    },
    (agentName) => {
      host.post({ type: "setSessionAgent", agentName });
    },
    (sessionId) => {
      host.post({ type: "openSession", sessionId });
    },
    (sessionId) => {
      host.post({ type: "dismissRecentSession", sessionId });
    },
    (path, options) => {
      host.post({
        type: "openWorkspacePath",
        path,
        ...(options?.target === "auto" ? { target: "auto" } : {}),
      });
    },
    (url) => {
      host.post({ type: "openExternalUrl", url });
    },
    (items, thoughtDurations, bashDurations) => {
      host.post({ type: "saveVisibleTrace", items, thoughtDurations, bashDurations });
    },
    (indicator, animate) => {
      host.post({ type: "tabActivity", indicator, animate });
    },
    (payload) => {
      host.post({
        type: "openPlanFile",
        requestId: payload.requestId,
        plan: payload.plan,
        ...(payload.name !== undefined ? { name: payload.name } : {}),
      });
    },
    (report) => {
      reportWebviewError(report);
    },
  );
  flushPendingExtensionMessages();
}

bindLiveClockTransport((active) => {
  host.post({ type: "liveClock", active });
});

host.onExtensionMessage((message: ExtensionToWebviewMessage) => {
  if (message.type === "clock") {
    publishHostClock(message.nowMs);
    return;
  }
  if (message.type === "sessionHistoryLoading") {
    if (view !== null) {
      view.handleMessage(message);
      return;
    }
    pendingSessionHistoryLoading = message.loading;
    return;
  }
  if (isInitPayload(message)) {
    if (view !== null) {
      return;
    }
    pendingInit = message;
    tryMountView();
    return;
  }
  if (message.type === "historyReplay") {
    if (view !== null) {
      return;
    }
    pendingHistory = message.events;
    tryMountView();
    return;
  }
  if (view !== null) {
    view.handleMessage(message);
    return;
  }
  pendingExtensionMessages.push(message);
});

host.post({ type: "ready" });
const initRetryTimer = window.setTimeout(() => {
  if (!initReceived) {
    host.post({ type: "ready" });
  }
}, 750);

const resizeObserverNoise = new Set([
  "ResizeObserver loop completed with undelivered notifications.",
  "ResizeObserver loop limit exceeded",
]);

window.addEventListener("error", (event) => {
  if (fatalErrorVisible) {
    return;
  }
  if (resizeObserverNoise.has(event.message)) {
    return;
  }
  const cause = event.error ?? event.message;
  if (cause === undefined || (typeof cause === "string" && cause.trim().length === 0)) {
    return;
  }
  void showFatalWebviewError(cause, "unhandled");
});

window.addEventListener("unhandledrejection", (event) => {
  if (fatalErrorVisible) {
    return;
  }
  void showFatalWebviewError(event.reason, "unhandled");
});
