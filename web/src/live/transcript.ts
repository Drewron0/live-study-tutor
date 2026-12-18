export type Role = "user" | "ai";

export interface TranscriptEntry {
  id: number;
  role: Role;
  text: string;
  final: boolean;
  interrupted?: boolean;
}

let nextId = 1;

/**
 * Append a streamed transcription chunk. Chunks for the same open (non-final)
 * entry of the same role are merged; a chunk from the other role closes the
 * open entry first.
 */
export function appendChunk(list: TranscriptEntry[], role: Role, chunk: string): TranscriptEntry[] {
  if (!chunk) return list;
  const out = list.slice();
  const last = out[out.length - 1];
  if (last && last.role === role && !last.final) {
    out[out.length - 1] = { ...last, text: last.text + chunk };
    return out;
  }
  if (last && !last.final) out[out.length - 1] = { ...last, final: true };
  out.push({ id: nextId++, role, text: chunk.trimStart(), final: false });
  return out;
}

/** Close every open entry (turn complete). Optionally flag the AI one as cut off. */
export function finalizeAll(list: TranscriptEntry[], interrupted = false): TranscriptEntry[] {
  if (!list.some((e) => !e.final)) return list;
  return list.map((e) =>
    e.final ? e : { ...e, final: true, interrupted: interrupted && e.role === "ai" ? true : e.interrupted },
  );
}
