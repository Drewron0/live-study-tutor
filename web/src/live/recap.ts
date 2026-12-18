/** End-of-session recap (SPEC §6): summary, confusions, 3 retrieval questions; export to .md. */
import type { Confusion } from "./tools";
import type { TranscriptEntry } from "./transcript";

export interface Recap {
  title: string;
  summary: string;
  confusions: { topic: string; explanation: string }[];
  questions: { question: string; answer: string }[];
}

export async function fetchRecap(transcript: TranscriptEntry[], confusions: Confusion[]): Promise<Recap> {
  const res = await fetch("/api/recap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      transcript: transcript.map(({ role, text }) => ({ role, text })),
      confusions: confusions.map(({ topic, note }) => ({ topic, note })),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Recap & { error?: string };
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

/** Enough conversation to be worth a recap: the learner asked and the tutor answered. */
export function canRecap(transcript: TranscriptEntry[]): boolean {
  return transcript.some((e) => e.role === "user") && transcript.some((e) => e.role !== "user");
}

const pad = (n: number) => String(n).padStart(2, "0");

export function recapFilename(recap: Recap, date = new Date()): string {
  const slug =
    recap.title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .slice(0, 48) || "rekap";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${slug}.md`;
}

/** Answers sit in <details>, so the file still works as a self-test. */
export function recapToMarkdown(recap: Recap, date = new Date()): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const lines = [`# ${recap.title || "Rekap belajar"}`, "", `_${day}_`, "", recap.summary, ""];
  if (recap.confusions.length) {
    lines.push("## Yang tadi membingungkan", "");
    for (const c of recap.confusions) lines.push(`- **${c.topic}**: ${c.explanation}`);
    lines.push("");
  }
  lines.push("## Uji diri", "");
  recap.questions.forEach((q, i) => {
    lines.push(`${i + 1}. ${q.question}`, "", `   <details><summary>Jawaban</summary>${q.answer}</details>`, "");
  });
  return lines.join("\n");
}

export function downloadMarkdown(recap: Recap): void {
  const url = URL.createObjectURL(new Blob([recapToMarkdown(recap)], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = recapFilename(recap);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
