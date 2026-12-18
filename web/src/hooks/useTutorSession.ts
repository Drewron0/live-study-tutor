import { useEffect, useState } from "react";
import { TutorSession, type Settings, type TutorState } from "../live/session";

/** One TutorSession for the app's lifetime, with its state as React state. */
export function useTutorSession(settings: Settings) {
  const [session] = useState(() => new TutorSession(settings));
  const [state, setState] = useState<TutorState>(session.state);

  // Dev only: window.__tutor lets you inspect the session from the console.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __tutor: TutorSession }).__tutor = session;
  }, [session]);

  useEffect(() => session.subscribe(setState), [session]);
  useEffect(() => () => session.stop(), [session]);
  useEffect(() => session.updateSettings(settings), [session, settings]);

  const active = state.status !== "idle" && state.status !== "error";
  return { session, state, active };
}
