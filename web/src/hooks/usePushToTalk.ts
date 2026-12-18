import { useEffect, useRef } from "react";

/**
 * Hold Space to talk. Releases on key up and when the window loses focus, so
 * the mic never stays open by accident.
 */
export function usePushToTalk(enabled: boolean, setTalking: (held: boolean) => void) {
  const ref = useRef(setTalking);
  ref.current = setTalking;

  useEffect(() => {
    if (!enabled) return;
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || typing(e.target)) return;
      e.preventDefault();
      ref.current(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e.target)) return;
      e.preventDefault();
      ref.current(false);
    };
    const release = () => ref.current(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
      release();
    };
  }, [enabled]);
}
