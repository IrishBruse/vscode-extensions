import {
  type FormEvent,
  type KeyboardEvent,
  type ReactElement,
  useCallback,
  useState,
} from "react";

type ComposerProps = {
  onSend: (text: string) => void;
  sendDisabled: boolean;
};

export function Composer({ onSend, sendDisabled }: ComposerProps): ReactElement {
  const [draft, setDraft] = useState("");

  const canSend = !sendDisabled && draft.trim().length > 0;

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

  return (
    <form className="composer-stack" onSubmit={onSubmit}>
      <label className="visually-hidden" htmlFor="grok-build-ui-message">
        Message
      </label>
      <div className="composer-frame">
        <div className="composer-input-wrap">
          <textarea
            id="grok-build-ui-message"
            className="composer-input"
            placeholder="Message Grok…"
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