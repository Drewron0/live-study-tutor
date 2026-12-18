import { useCallback, useRef, useState } from "react";
import { fetchRecap, type Recap } from "../live/recap";
import type { Confusion } from "../live/tools";
import type { TranscriptEntry } from "../live/transcript";

export type RecapState =
  | { status: "closed" }
  | { status: "loading" }
  | { status: "ready"; recap: Recap }
  | { status: "error"; error: string };

/** Recap panel state. A recap is reused until the transcript changes. */
export function useRecap(transcript: TranscriptEntry[], confusions: Confusion[]) {
  const [state, setState] = useState<RecapState>({ status: "closed" });
  const cache = useRef<{ for: TranscriptEntry[]; recap: Recap } | null>(null);
  const request = useRef(0);

  const generate = useCallback(
    (force = false) => {
      if (!force && cache.current?.for === transcript) {
        setState({ status: "ready", recap: cache.current.recap });
        return;
      }
      const id = ++request.current;
      setState({ status: "loading" });
      fetchRecap(transcript, confusions).then(
        (recap) => {
          if (id !== request.current) return;
          cache.current = { for: transcript, recap };
          setState({ status: "ready", recap });
        },
        (err: unknown) => {
          if (id !== request.current) return;
          setState({ status: "error", error: err instanceof Error ? err.message : String(err) });
        },
      );
    },
    [transcript, confusions],
  );

  const close = useCallback(() => {
    request.current++;
    setState({ status: "closed" });
  }, []);

  return { state, open: generate, retry: () => generate(true), close };
}
