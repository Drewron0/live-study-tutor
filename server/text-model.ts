import Anthropic from "@anthropic-ai/sdk";
import { serverClient } from "./routes/token.js";

/**
 * Text generation for visuals (diagrams, animations, illustrations) and
 * recaps. Tries providers in TEXT_PROVIDERS order (default: claude, then
 * gemini) and uses the first one that is configured and answers. Gemini is
 * the backup: the Live voice already needs a Gemini key, so it is always there.
 */

export interface TextRequest {
  system: string;
  prompt: string;
  /** "low" for quick structured output (diagrams), "medium" for richer work. */
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  /** Per-model time limit; default TEXT_TIMEOUT_MS. */
  timeoutMs?: number;
  /** Ask for a JSON object (Gemini enforces it; Claude follows the prompt). */
  json?: boolean;
}

export interface TextResult {
  text: string;
  provider: string;
  model: string;
}

interface Provider {
  name: string;
  model(): string;
  configured(): boolean;
  generate(req: TextRequest): Promise<string>;
}

/** Per-model limit, so a slow or stuck model falls through to the next one quickly. */
const TIMEOUT_MS = Number(process.env.TEXT_TIMEOUT_MS || 12_000);

let anthropic: Anthropic | null = null;

const claude: Provider = {
  name: "claude",
  model: () => process.env.CLAUDE_TEXT_MODEL || "claude-opus-5-5",
  // An `ant auth login` profile also works, but it cannot be detected cheaply;
  // set CLAUDE_ENABLED=1 to try Claude without an env key.
  configured: () =>
    !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.CLAUDE_ENABLED === "1"),
  async generate(req) {
    anthropic ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
    const response = await anthropic.beta.messages.create(
      {
      model: this.model(),
      max_tokens: req.maxTokens ?? 16000,
      // Opus 5.5 thinks adaptively; effort controls depth and latency.
      output_config: { effort: req.effort ?? "low" },
      // If the model declines, the API retries on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: req.system,
      messages: [{ role: "user", content: req.prompt }],
      },
      { timeout: req.timeoutMs ?? TIMEOUT_MS },
    );
    if (response.stop_reason === "refusal") throw new Error("Claude menolak permintaan ini");
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (!text.trim()) throw new Error(`Claude mengembalikan teks kosong (${response.stop_reason})`);
    return text;
  },
};

/** GEMINI_TEXT_MODEL may list several models, tried in order (e.g. when one is overloaded). */
// Fastest first, for everything: under load the stronger Flash often answers
// 503 or hangs, while Flash-Lite made good diagrams and animations in ~1-7 s.
function geminiModels(): string[] {
  const list = (process.env.GEMINI_TEXT_MODEL || "gemini-flash-lite-latest,gemini-flash-latest")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : ["gemini-flash-latest"];
}

const gemini: Provider & { lastModel?: string } = {
  name: "gemini",
  model() {
    return this.lastModel ?? geminiModels().join("|");
  },
  configured: () => !!process.env.GEMINI_API_KEY,
  async generate(req) {
    let lastErr: unknown;
    for (const model of geminiModels()) {
      try {
        const response = await serverClient().models.generateContent({
          model,
          contents: req.prompt,
          config: {
            systemInstruction: req.system,
            maxOutputTokens: req.maxTokens ?? 16000,
            httpOptions: { timeout: req.timeoutMs ?? TIMEOUT_MS },
            ...(req.json ? { responseMimeType: "application/json" } : {}),
          },
        });
        const text = response.text ?? "";
        if (!text.trim()) throw new Error(`${model} mengembalikan teks kosong`);
        this.lastModel = model;
        return text;
      } catch (err) {
        console.warn(`[text] gemini ${model} gagal:`, err instanceof Error ? err.message.slice(0, 160) : err);
        lastErr = err;
      }
    }
    throw lastErr;
  },
};

const PROVIDERS: Record<string, Provider> = { claude, gemini };

export function providerOrder(): Provider[] {
  const names = (process.env.TEXT_PROVIDERS || "claude,gemini")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return names.map((n) => PROVIDERS[n]).filter((p): p is Provider => !!p && p.configured());
}

export async function generateText(req: TextRequest): Promise<TextResult> {
  const providers = providerOrder();
  if (!providers.length) throw new Error("Tidak ada model teks: isi ANTHROPIC_API_KEY atau GEMINI_API_KEY di .env");
  const errors: string[] = [];
  for (const p of providers) {
    try {
      return { text: await p.generate(req), provider: p.name, model: p.model() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[text] ${p.name} gagal, coba berikutnya:`, msg);
      errors.push(`${p.name}: ${msg}`);
    }
  }
  throw new Error(`Semua model teks gagal. ${errors.join(" | ")}`);
}

/** Strip a ```lang fence if the model added one. */
export function stripFence(text: string): string {
  const m = text.trim().match(/^```[\w-]*\n([\s\S]*?)\n?```$/);
  return (m ? m[1] : text).trim();
}
