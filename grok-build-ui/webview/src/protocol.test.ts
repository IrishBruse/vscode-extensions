import { describe, expect, it } from "vite-plus/test";
import { parseHostToWebviewMessage } from "./protocol";

describe("parseHostToWebviewMessage", () => {
  it("parses agent markdown", () => {
    expect(parseHostToWebviewMessage({ type: "agent", text: "# Hi" })).toEqual({
      type: "agent",
      text: "# Hi",
    });
  });

  it("parses turnComplete", () => {
    expect(parseHostToWebviewMessage({ type: "turnComplete" })).toEqual({
      type: "turnComplete",
    });
  });

  it("rejects malformed payloads", () => {
    expect(parseHostToWebviewMessage({ type: "status" })).toBeUndefined();
    expect(parseHostToWebviewMessage("ready")).toBeUndefined();
  });
});
