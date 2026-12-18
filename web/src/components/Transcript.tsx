import { memo, useEffect, useRef } from "react";
import type { TranscriptEntry } from "../live/transcript";
import "./Transcript.css";

/** Running transcript. Speaker is shown by a coloured rule, not a label. */
export const Transcript = memo(function Transcript({ entries }: { entries: TranscriptEntry[] }) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    // Follow new text only if the reader is already near the bottom.
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 160) box.scrollTop = box.scrollHeight;
  }, [entries]);

  return (
    <div className="transcript" ref={boxRef} aria-label="Transkrip" role="log">
      {entries.map((e) => (
        <p
          key={e.id}
          className={`transcript__line transcript__line--${e.role}${e.final ? "" : " is-live"}`}
          aria-label={e.role === "user" ? "Kamu" : "Tutor"}
        >
          {e.text}
          {e.interrupted && <span className="transcript__cut">…</span>}
        </p>
      ))}
    </div>
  );
});
