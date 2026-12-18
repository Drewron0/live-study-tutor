import { GoogleGenAI, type LiveServerMessage } from "@google/genai";
import { createLiveToken } from "../routes/token.js";
const qs = ["So basically entropy is just disorder, right?", "Why does gradient descent need a learning rate?", "Bedanya TCP sama UDP apa sih, singkat aja", "Wait, kenapa attention itu pakai softmax?"];
const { token, model, config, apiVersion } = await createLiveToken({});
const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion } });
let cur = ""; let done: (() => void) | null = null; const out: string[] = [];
const s = await ai.live.connect({ model, config, callbacks: { onmessage(m: LiveServerMessage) {
  const sc = m.serverContent; if (sc?.outputTranscription?.text) cur += sc.outputTranscription.text;
  if (sc?.turnComplete) { out.push(cur.trim()); cur = ""; done?.(); } } } });
for (const q of qs) { const p = new Promise<void>(r => done = r);
  s.sendClientContent({ turns: [{ role: "user", parts: [{ text: q }] }], turnComplete: true });
  await Promise.race([p, new Promise(r => setTimeout(r, 45000))]); }
s.close();
console.log(`languageCode=${(config.speechConfig as any)?.languageCode ?? "(none)"}`);
qs.forEach((q, i) => console.log(`\nQ: ${q}\nA: ${(out[i] ?? "").slice(0, 220)}`));
