import { type ReactElement, useEffect, useReducer, useRef } from "react";
import { Composer } from "./Composer";
import { postReady, postSend, subscribeHostMessages } from "./host";
import type { HostToWebviewMessage } from "./protocol";
import { MarkdownView } from "./MarkdownView";

type TranscriptItem =
  | { kind: "user"; text: string }
  | { kind: "agent"; text: string };

type AppState = {
  items: TranscriptItem[];
  inFlight: boolean;
  statusText: string;
  errorText: string;
};

type AppAction =
  | { type: "host"; message: HostToWebviewMessage }
  | { type: "send"; text: string };

const initialState: AppState = {
  items: [],
  inFlight: false,
  statusText: "",
  errorText: "",
};

function reduceAppState(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "send":
      return {
        ...state,
        inFlight: true,
        errorText: "",
      };
    case "host": {
      const message = action.message;
      switch (message.type) {
        case "status":
          return { ...state, statusText: message.text, errorText: "" };
        case "error":
          return { ...state, errorText: message.text, inFlight: false };
        case "turnComplete":
          return { ...state, inFlight: false };
        case "user":
          return {
            ...state,
            items: [...state.items, { kind: "user", text: message.text }],
          };
        case "agent": {
          const last = state.items[state.items.length - 1];
          if (state.inFlight && last !== undefined && last.kind === "agent") {
            const items = state.items.slice(0, -1);
            items.push({ kind: "agent", text: message.text });
            return { ...state, items };
          }
          return {
            ...state,
            items: [...state.items, { kind: "agent", text: message.text }],
          };
        }
        default: {
          const _exhaustive: never = message;
          return state;
        }
      }
    }
    default: {
      const _exhaustive: never = action;
      return state;
    }
  }
}

function ComposerStatus({
  statusText,
  errorText,
}: {
  statusText: string;
  errorText: string;
}): ReactElement | null {
  const text = errorText.length > 0 ? errorText : statusText;
  if (text.length === 0) {
    return null;
  }
  const className =
    errorText.length > 0 ? "composer-status composer-status--error" : "composer-status";
  return <p className={className}>{text}</p>;
}

export function GrokBuildUiApp(): ReactElement {
  const [state, dispatch] = useReducer(reduceAppState, initialState);
  const traceEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    postReady();
    return subscribeHostMessages((message) => {
      dispatch({ type: "host", message });
    });
  }, []);

  useEffect(() => {
    traceEndRef.current?.scrollIntoView({ block: "end" });
  }, [state.items]);

  const onSend = (text: string) => {
    dispatch({ type: "send", text });
    postSend(text);
  };

  return (
    <div className="grok-build-ui-shell">
      <div className="agent-trace" role="log" aria-live="polite" aria-relevant="additions">
        {state.items.length === 0 ? (
          <p className="transcript-empty">Ask Grok</p>
        ) : (
          state.items.map((item, index) =>
            item.kind === "user" ? (
              <div key={index} className="user-prompt-bar">
                {item.text}
              </div>
            ) : (
              <div key={index} className="agent-response">
                <MarkdownView text={item.text} />
              </div>
            ),
          )
        )}
        <div ref={traceEndRef} className="agent-trace-follow-gap" aria-hidden="true" />
      </div>
      <div className="grok-build-ui-composer-stack">
        <ComposerStatus statusText={state.statusText} errorText={state.errorText} />
        <Composer onSend={onSend} sendDisabled={state.inFlight} />
      </div>
    </div>
  );
}