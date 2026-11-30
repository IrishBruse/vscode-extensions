export type FormattedWebviewError = {
  message: string;
  stack?: string;
};

/** Normalizes thrown values for the fatal-error panel and host reporting. */
export function formatUnknownError(error: unknown): FormattedWebviewError {
  if (error instanceof Error) {
    const message = error.message.trim().length > 0 ? error.message : error.name;
    return {
      message,
      ...(error.stack !== undefined && error.stack.length > 0 ? { stack: error.stack } : {}),
    };
  }
  if (typeof error === "string") {
    const trimmed = error.trim();
    return { message: trimmed.length > 0 ? trimmed : "Unknown error" };
  }
  try {
    const json = JSON.stringify(error);
    if (json !== undefined && json !== "{}") {
      return { message: json };
    }
  } catch {
    // fall through
  }
  return { message: "Unknown error" };
}