import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import { generateText, stripFence } from "../text-model.js";

const recapPrompt = fileURLToPath(new URL("../prompts/recap.md", import.meta.url));

export interface Recap {
  title: string;
  summary: string;
  confusions: { topic: string; explanation: string }[];
  questions: { question: string; answer: string }[];
}

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Parse and normalise the model's JSON; throws if the essentials are missing. */
export function parseRecap(raw: string): Recap {
  const text = stripFence(raw);
  const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const recap: Recap = {
    title: s(json.title),
    summary: s(json.summary),
    confusions: list(json.confusions)
      .map((c) => ({ topic: s(c.topic), explanation: s(c.explanation) }))
      .filter((c) => c.topic),
    questions: list(json.questions)
      .map((q) => ({ question: s(q.question), answer: s(q.answer) }))
      .filter((q) => q.question)
      .slice(0, 3),
  };
  if (!recap.summary || recap.questions.length === 0) throw new Error("rekap tidak lengkap");
  return recap;
}

interface Line {
  role: string;
  text: string;
}

/** Transcript as plain dialogue, newest kept if it is very long. */
export function formatTranscript(lines: Line[], maxChars = 60_000): string {
  const text = lines.map((l) => `${l.role === "user" ? "Student" : "Tutor"}: ${l.text.trim()}`).join("\n");
  return text.length > maxChars ? `[earlier part omitted]\n${text.slice(-maxChars)}` : text;
}

export const recapRouter = Router();

/** POST /api/recap { transcript: [{role, text}], confusions: [{topic, note}] } → Recap */
recapRouter.post("/recap", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const lines = (Array.isArray(body.transcript) ? body.transcript : [])
    .filter((l): l is Line => typeof l?.text === "string" && typeof l?.role === "string")
    .filter((l) => l.text.trim());
  if (!lines.length) {
    res.status(400).json({ error: "transkrip kosong" });
    return;
  }
  const notes = (Array.isArray(body.confusions) ? body.confusions : [])
    .map((c: Record<string, unknown>) => `- ${s(c?.topic)}: ${s(c?.note)}`)
    .filter((l: string) => l.length > 4);
  const prompt = `TRANSCRIPT:\n${formatTranscript(lines)}\n\nTUTOR NOTES ON CONFUSION:\n${notes.join("\n") || "(none)"}`;
  try {
    const system = readFileSync(recapPrompt, "utf8");
    const ask = () => generateText({ system, prompt, effort: "medium", timeoutMs: 45_000, json: true });
    let recap: Recap;
    try {
      recap = parseRecap((await ask()).text);
    } catch {
      recap = parseRecap((await ask()).text); // one retry on malformed JSON
    }
    res.json(recap);
  } catch (err) {
    console.error("[recap]", err);
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
