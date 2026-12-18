import { describe, expect, it } from "vitest";
import { friendlyError } from "./session";

describe("friendlyError", () => {
  it("maps mic permission errors", () => {
    expect(friendlyError(new DOMException("Permission denied", "NotAllowedError"))).toMatch(/Mikrofon diblokir/);
  });
  it("maps quota errors from a closed Live connection", () => {
    const e = new Error("Live connection closed before setup completed (code 1011): You exceeded your current quota");
    expect(friendlyError(e)).toMatch(/Kuota Gemini API habis/);
    expect(friendlyError(new Error("Koneksi ditutup (1011) You exceeded your current quota"))).toMatch(/Kuota/);
  });
  it("passes other messages through", () => {
    expect(friendlyError(new Error("x"))).toBe("x");
  });
});
