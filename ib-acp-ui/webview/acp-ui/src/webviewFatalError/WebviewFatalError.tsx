import type { ReactElement } from "react";
import { Button } from "../components/vscode/Button/Button";
import "./WebviewFatalError.css";
import { formatUnknownError, type FormattedWebviewError } from "./formatUnknownError";

export type WebviewFatalErrorProps = {
  error: unknown;
  title?: string;
  hint?: string;
  onTryAgain?: () => void;
  onReload?: () => void;
};

function formatted(error: unknown): FormattedWebviewError {
  return formatUnknownError(error);
}

/**
 * Full-panel error state when the chat UI cannot render.
 */
export function WebviewFatalError({
  error,
  title = "Chat UI crashed",
  hint = "Try again to remount the panel, or reload the webview if the problem persists.",
  onTryAgain,
  onReload = () => {
    window.location.reload();
  },
}: WebviewFatalErrorProps): ReactElement {
  const { message, stack } = formatted(error);
  return (
    <div className="acp-ui-fatal" role="alert" aria-live="assertive">
      <div className="acp-ui-fatal__icon" aria-hidden="true">
        !
      </div>
      <h1 className="acp-ui-fatal__title">{title}</h1>
      <p className="acp-ui-fatal__message">{message}</p>
      {hint.length > 0 ? <p className="acp-ui-fatal__message">{hint}</p> : null}
      {stack !== undefined ? (
        <details className="acp-ui-fatal__details">
          <summary>Technical details</summary>
          <pre className="acp-ui-fatal__stack">{stack}</pre>
        </details>
      ) : null}
      <div className="acp-ui-fatal__actions">
        {onTryAgain !== undefined ? (
          <Button type="button" onClick={onTryAgain}>
            Try again
          </Button>
        ) : null}
        <Button type="button" variant="secondary" onClick={onReload}>
          Reload webview
        </Button>
      </div>
    </div>
  );
}