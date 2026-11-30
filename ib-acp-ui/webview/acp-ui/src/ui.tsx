import { useState, type ReactElement, type RefObject } from "react";
import type { AgentTabIndicator } from "../../../src/protocol/agentTabTitle";
import type { AcpUiPromptImage, WorkspacePathOpenTarget } from "../../../src/protocol/extensionHostMessages";
import { createRoot } from "react-dom/client";
import type { ChatState, ExtensionMessageAfterInit, InitPayload, TraceItem } from "./chatReducer";
import { AcpUiApp } from "./AcpUiApp";
import { AcpUiErrorBoundary } from "./webviewFatalError/AcpUiErrorBoundary";
import { formatUnknownError } from "./webviewFatalError/formatUnknownError";

export type { ExtensionMessageAfterInit, InitPayload } from "./chatReducer";

export type WebviewErrorReport = {
  message: string;
  stack?: string;
  source: "render" | "boot" | "unhandled";
};

export type ChatView = {
  handleMessage(message: ExtensionMessageAfterInit): void;
};

/**
 * Mounts the ACP UI into `root`. Returns a view handle whose `handleMessage`
 * must be called for every non-init message received from the host.
 */
export function mountChatView(
  root: HTMLElement,
  init: InitPayload,
  postSend: (body: string, images?: AcpUiPromptImage[]) => void,
  postCancel: () => void,
  postRenameSession: (title: string) => void,
  postResetSession: () => void,
  postSetSessionModel: (modelId: string) => void,
  postSetSessionConfigOption: (configId: string, value: string | boolean) => void,
  postSaveHistory: (entries: string[]) => void,
  postPermissionResponse: (
    payload:
      | { requestId: string; selectedOptionId: string }
      | { requestId: string; cancelled: true },
  ) => void,
  postCursorAskQuestionResponse: (payload: {
    requestId: string;
    outcome:
      | {
          outcome: "answered";
          answers: Array<{
            questionId: string;
            selectedOptionIds: string[];
          }>;
        }
      | { outcome: "skipped"; reason?: string }
      | { outcome: "cancelled" };
  }) => void,
  postCursorCreatePlanResponse: (payload: {
    requestId: string;
    outcome:
      | { outcome: "accepted"; planUri?: string }
      | { outcome: "rejected"; reason?: string }
      | { outcome: "cancelled" };
  }) => void,
  initialChatState?: ChatState,
  postOpenNewChat?: () => void,
  postSetSessionAgent?: (agentName: string) => void,
  postOpenSession?: (sessionId: string) => void,
  postDismissRecent?: (sessionId: string) => void,
  postOpenWorkspacePath?: (path: string, options?: { target?: WorkspacePathOpenTarget }) => void,
  postOpenExternalUrl?: (url: string) => void,
  postSaveVisibleTrace?: (
    items: TraceItem[],
    thoughtDurations: number[],
    bashDurations: ChatState["bashDurations"],
  ) => void,
  postTabActivity?: (indicator: AgentTabIndicator | null, animate: boolean) => void,
  postOpenPlan?: (payload: { requestId: string; name?: string; plan: string }) => void,
  onWebviewError?: (report: WebviewErrorReport) => void,
): ChatView {
  root.replaceChildren();
  root.className = "root agent-root";
  const extensionDispatchRef: RefObject<((message: ExtensionMessageAfterInit) => void) | null> = {
    current: null,
  };
  const pendingExtensionMessages: ExtensionMessageAfterInit[] = [];
  const flushPendingExtensionMessages = (): void => {
    const dispatch = extensionDispatchRef.current;
    if (dispatch === null) {
      return;
    }
    for (const message of pendingExtensionMessages) {
      dispatch(message);
    }
    pendingExtensionMessages.length = 0;
  };

  function ChatRoot(): ReactElement {
    const [recoverSeed, setRecoverSeed] = useState(0);
    return (
      <AcpUiErrorBoundary
        key={recoverSeed}
        onRecover={() => {
          setRecoverSeed((seed) => seed + 1);
        }}
        onError={(error, info) => {
          const formatted = formatUnknownError(error);
          onWebviewError?.({
            message: formatted.message,
            ...(formatted.stack !== undefined ? { stack: formatted.stack } : {}),
            source: "render",
          });
          console.error(error, info.componentStack);
        }}
      >
        <AcpUiApp
          init={init}
          initialChatState={initialChatState}
          postSend={postSend}
          postCancel={postCancel}
          postRenameSession={postRenameSession}
          postResetSession={postResetSession}
          postSetSessionModel={postSetSessionModel}
          postSetSessionConfigOption={postSetSessionConfigOption}
          postSaveHistory={postSaveHistory}
          postSaveVisibleTrace={postSaveVisibleTrace}
          postTabActivity={postTabActivity}
          postOpenNewChat={postOpenNewChat}
          postSetSessionAgent={postSetSessionAgent}
          postOpenSession={postOpenSession}
          postDismissRecent={postDismissRecent}
          postOpenWorkspacePath={postOpenWorkspacePath}
          postOpenExternalUrl={postOpenExternalUrl}
          postPermissionResponse={postPermissionResponse}
          postCursorAskQuestionResponse={postCursorAskQuestionResponse}
          postCursorCreatePlanResponse={postCursorCreatePlanResponse}
          postOpenPlan={postOpenPlan}
          extensionDispatchRef={extensionDispatchRef}
          onExtensionDispatchReady={flushPendingExtensionMessages}
        />
      </AcpUiErrorBoundary>
    );
  }

  const reactRoot = createRoot(root);
  reactRoot.render(<ChatRoot />);
  return {
    handleMessage(message: ExtensionMessageAfterInit): void {
      const dispatch = extensionDispatchRef.current;
      if (dispatch === null) {
        pendingExtensionMessages.push(message);
        return;
      }
      dispatch(message);
    },
  };
}