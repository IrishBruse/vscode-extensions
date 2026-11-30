import { Component, type ErrorInfo, type ReactElement, type ReactNode } from "react";
import { WebviewFatalError } from "./WebviewFatalError";

export type AcpUiErrorBoundaryProps = {
  children: ReactNode;
  onError?: (error: unknown, info: ErrorInfo) => void;
  onRecover: () => void;
};

type AcpUiErrorBoundaryState = {
  error?: unknown;
};

/**
 * Catches render errors in the chat tree so the webview shows a recovery panel.
 */
export class AcpUiErrorBoundary extends Component<AcpUiErrorBoundaryProps, AcpUiErrorBoundaryState> {
  state: AcpUiErrorBoundaryState = {};

  static getDerivedStateFromError(error: unknown): AcpUiErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  render(): ReactElement {
    if (this.state.error !== undefined) {
      return (
        <WebviewFatalError
          error={this.state.error}
          onTryAgain={() => {
            this.props.onRecover();
          }}
        />
      );
    }
    return <>{this.props.children}</>;
  }
}