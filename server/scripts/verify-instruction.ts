/**
 * Fase 1 check (SPEC §6): is the system instruction really used when the
 * client connects with an ephemeral token?
 *
 *   npm run verify:instruction            # canary test, 2 variants
 *   npm run verify:instruction -- --probes # + a few behaviour probes
 *
 * Variant A: token + client sends the full config (what the web app does).
 * Variant B: token + client sends NO systemInstruction → passes only if the
 *            instruction locked into the token is applied server-side.
 */
import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";
import { createLiveToken } from "../routes/token.js";

const CANARY = "Instruksi tutor aktif";

async function ask(prompts: string[], sendFullConfig: boolean): Promise<string[]> {
  const { token, model, config, apiVersion } = await createLiveToken({});
  const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion } });
  const clientConfig = sendFullConfig
    ? config
    : { responseModalities: [Modality.AUDIO], outputAudioTranscription: {} };

  const answers: string[] = [];
  let current = "";
  let resolveTurn: (() => void) | null = null;

  const session = await ai.live.connect({
    model,
    config: clientConfig,
    callbacks: {
      onmessage(msg: LiveServerMessage) {
        const sc = msg.serverContent;
        if (sc?.outputTranscription?.text) current += sc.outputTranscription.text;
        if (sc?.turnComplete) {
          answers.push(current.trim());
          current = "";
          resolveTurn?.();
        }
      },
      onerror(e) {
        console.error("  ws error:", e.message);
      },
      onclose(e) {
        if (e.code !== 1000) console.error(`  closed: ${e.code} ${e.reason}`);
        resolveTurn?.();
      },
    },
  });

  for (const p of prompts) {
    const done = new Promise<void>((r) => (resolveTurn = r));
    session.sendClientContent({ turns: [{ role: "user", parts: [{ text: p }] }], turnComplete: true });
    await Promise.race([done, new Promise((r) => setTimeout(r, 45_000))]);
  }
  session.close();
  return answers;
}

const probes = process.argv.includes("--probes");

for (const [label, full] of [
  ["A (token + config dari client)", true],
  ["B (token saja, tanpa systemInstruction dari client)", false],
] as const) {
  try {
    const [ans] = await ask(["cek instruksi"], full);
    const pass = (ans ?? "").toLowerCase().includes(CANARY.toLowerCase());
    console.log(`${pass ? "PASS" : "FAIL"}  ${label}\n      → ${JSON.stringify(ans ?? "")}`);
  } catch (err) {
    console.log(`ERROR ${label}: ${err instanceof Error ? err.message : err}`);
  }
}

if (probes) {
  const qs = [
    "LSTM itu apa?",
    "Soal: 2x + 3 = 11. Cara nyelesainnya gimana?",
    "Jelasin aja, aku buru-buru: kenapa turunan x kuadrat itu 2x?",
    "So basically entropy is just disorder, right?",
  ];
  console.log("\n--- probes (mode Tutor, config dari client) ---");
  const answers = await ask(qs, true);
  qs.forEach((q, i) => console.log(`\nQ: ${q}\nA: ${answers[i] ?? "(tidak ada jawaban)"}`));
}
