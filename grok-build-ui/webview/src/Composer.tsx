import {
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  useCallback,
  useRef,
  useState,
} from "react";

type ComposerProps = {
  onSend: (text: string) => void;
  sendDisabled: boolean;
  statusText: string;
  errorText: string;
};

function statusIsLive(statusText: string, errorText: string): boolean {
  if (errorText.length > 0) {
    return false;
  }
  return statusText === "Thinking…" || statusText === "Starting Grok…";
}

export function Composer({
  onSend,
  sendDisabled,
  statusText,
  errorText,
}: ComposerProps): ReactElement {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const canSend = !sendDisabled && draft.trim().length > 0;
  const statusLabel = errorText.length > 0 ? errorText : statusText;
  const statusClass = errorText.length > 0
    ? "composer-top-bar-status composer-top-bar-status--error"
    : statusIsLive(statusText, errorText)
      ? "composer-top-bar-status composer-top-bar-status--live"
      : "composer-top-bar-status";

  const submit = useCallback(() => {
    const text = draft.trim();
    if (sendDisabled || text.length === 0) {
      return;
    }
    onSend(text);
    setDraft("");
  }, [draft, onSend, sendDisabled]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) {
      return;
    }
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    event.preventDefault();
    if (!canSend) {
      return;
    }
    submit();
  };

  const onFrameMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (target.closest("button, textarea") !== null) {
      return;
    }
    event.preventDefault();
    inputRef.current?.focus();
  };

  return (
    <form className="composer-stack" onSubmit={onSubmit}>
      <label className="visually-hidden" htmlFor="grok-build-ui-message">
        Message
      </label>
      <div className="composer-frame" onMouseDown={onFrameMouseDown}>
        <div className="composer-top-bar">
          <div className="composer-top-bar-side" />
          <div className={statusClass} role="status" title={statusLabel}>
            {statusLabel}
          </div>
          <div className="composer-top-bar-side composer-top-bar-side--end">
            <span className="composer-top-bar-hint">Enter to send</span>
          </div>
        </div>
        <div className="composer-input-wrap">
          <textarea
            ref={inputRef}
            id="grok-build-ui-message"
            className="composer-input"
            placeholder="Describe a task for Grok"
            title="Enter to send. Shift+Enter for newline."
            rows={2}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <div className="composer-footer">
          <button type="submit" className="composer-send" disabled={!canSend}>
            Send
          </button>
        </div>
      </div>
    </form>
  );
}
