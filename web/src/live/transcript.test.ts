import { describe, expect, it } from "vitest";
import { appendChunk, finalizeAll, type TranscriptEntry } from "./transcript";

describe("transcript", () => {
  it("merges chunks of the same role and splits on role change", () => {
    let t: TranscriptEntry[] = [];
    t = appendChunk(t, "user", " LSTM");
    t = appendChunk(t, "user", " itu apa?");
    t = appendChunk(t, "ai", "Long short-term");
    t = appendChunk(t, "ai", " memory.");
    expect(t.map((e) => [e.role, e.text, e.final])).toEqual([
      ["user", "LSTM itu apa?", true],
      ["ai", "Long short-term memory.", false],
    ]);
  });

  it("finalizeAll closes open entries and marks interruptions on the AI entry", () => {
    let t: TranscriptEntry[] = appendChunk([], "ai", "Jadi");
    t = finalizeAll(t, true);
    expect(t[0]).toMatchObject({ final: true, interrupted: true });
    // a new chunk after finalize starts a new entry
    t = appendChunk(t, "ai", "baru");
    expect(t).toHaveLength(2);
  });

  it("ignores empty chunks and is a no-op when nothing is open", () => {
    const t = finalizeAll(appendChunk([], "user", "hi"));
    expect(appendChunk(t, "user", "")).toBe(t);
    expect(finalizeAll(t)).toBe(t);
  });
});
