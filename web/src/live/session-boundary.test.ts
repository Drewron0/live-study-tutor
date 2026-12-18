import { expect, it, vi } from "vitest";
import { TutorSession } from "./session";
import { SpeakerOutput } from "./audio-out";

it("keeps the finished session available for recap and clears it when starting another", async () => {
  const session = new TutorSession({ voice: "Kore", silenceMs: 1200, pushToTalk: false, screenIntervalMs: 1000 });
  session.state.transcript = [{ id: 1, role: "user", text: "Apa itu gradien?", final: true }];
  session.state.confusions = [{ topic: "gradien", note: "arah", at: 1 }];
  session.stop();
  expect(session.state.transcript).toHaveLength(1);
  expect(session.state.confusions).toHaveLength(1);
  const speaker = vi.spyOn(SpeakerOutput.prototype, "start").mockRejectedValue(new Error("test device"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await session.start();
    expect(session.state.transcript).toEqual([]);
    expect(session.state.confusions).toEqual([]);
  } finally {
    speaker.mockRestore();
    log.mockRestore();
  }
});
