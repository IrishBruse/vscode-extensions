import { describe, expect, it } from "vite-plus/test";
import { formatUnknownError } from "./formatUnknownError";

describe("formatUnknownError", () => {
  it("reads message and stack from Error", () => {
    const error = new Error("boom");
    error.stack = "Error: boom\n    at test";
    expect(formatUnknownError(error)).toEqual({
      message: "boom",
      stack: "Error: boom\n    at test",
    });
  });

  it("falls back when the thrown value is a string", () => {
    expect(formatUnknownError("connection lost")).toEqual({ message: "connection lost" });
  });
});