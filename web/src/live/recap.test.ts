import { describe, expect, it } from "vitest";
import { canRecap, recapFilename, recapToMarkdown, type Recap } from "./recap";

const recap: Recap = {
  title: "Memahami Layer Normalization",
  summary: "Ringkasan.",
  confusions: [{ topic: "Layer norm vs batch norm", explanation: "Beda sumbu statistik." }],
  questions: [{ question: "Kenapa tidak tergantung batch?", answer: "Statistik per contoh." }],
};
const day = new Date(2026, 11, 18);

describe("recap", () => {
  it("needs both a question and an answer", () => {
    expect(canRecap([])).toBe(false);
    expect(canRecap([{ role: "user", text: "a" } as never])).toBe(false);
    expect(canRecap([{ role: "user", text: "a" } as never, { role: "ai", text: "b" } as never])).toBe(true);
  });
  it("names the file by date and title", () => {
    expect(recapFilename(recap, day)).toBe("2026-12-18-memahami-layer-normalization.md");
    expect(recapFilename({ ...recap, title: "!!!" }, day)).toBe("2026-12-18-rekap.md");
  });
  it("writes markdown with hidden answers", () => {
    const md = recapToMarkdown(recap, day);
    expect(md).toContain("# Memahami Layer Normalization");
    expect(md).toContain("- **Layer norm vs batch norm**: Beda sumbu statistik.");
    expect(md).toContain("1. Kenapa tidak tergantung batch?");
    expect(md).toContain("<details><summary>Jawaban</summary>Statistik per contoh.</details>");
  });
  it("leaves out the confusion section when there were none", () => {
    expect(recapToMarkdown({ ...recap, confusions: [] }, day)).not.toContain("membingungkan");
  });
});
