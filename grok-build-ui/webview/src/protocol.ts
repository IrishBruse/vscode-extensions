export type HostToWebviewMessage =
  | { type: "status"; text: string }
  | { type: "user"; text: string }
  | { type: "agent"; text: string }
  | { type: "turnComplete" }
  | { type: "error"; text: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

export function parseHostToWebviewMessage(raw: unknown): HostToWebviewMessage | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const type = raw.type;
  if (type === "status" && typeof raw.text === "string") {
    return { type: "status", text: raw.text };
  }
  if (type === "user" && typeof raw.text === "string") {
    return { type: "user", text: raw.text };
  }
  if (type === "agent" && typeof raw.text === "string") {
    return { type: "agent", text: raw.text };
  }
  if (type === "turnComplete") {
    return { type: "turnComplete" };
  }
  if (type === "error" && typeof raw.text === "string") {
    return { type: "error", text: raw.text };
  }
  return undefined;
}