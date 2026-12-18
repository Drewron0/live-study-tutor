/**
 * Fase 1 end-to-end audio test, no microphone needed.
 * Streams spoken questions (test-audio/*.wav, see scripts/make-test-audio.ps1)
 * to Gemini Live exactly like the web app does: continuous 100 ms PCM16 16 kHz
 * chunks, silence between utterances, same token + config.
 *
 *   npm run e2e:audio                 # turns + read-aloud + barge-in
 *   npm run e2e:audio -- --soak 5     # plus a 5-minute stability run
 *   npm run e2e:audio -- --screen     # screen frame: question about it, read-aloud
 *   npm run e2e:audio -- --bargein --repeat 5 --trace
 *   npm run e2e:audio -- --visual     # Fase 3: diagram unprompted, debate mode
 *   npm run e2e:audio -- --fase4      # Fase 4: animation, mark_confusion, marked area
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FunctionResponseScheduling, GoogleGenAI, type LiveServerMessage, type Session } from "@google/genai";
import { createLiveToken } from "../routes/token.js";

const RATE = 16000;
// Same as the app. `--silent` reproduces the old behaviour (tutor stays mute after a tool call).
const TOOL_SCHEDULING = process.argv.includes("--silent")
  ? FunctionResponseScheduling.SILENT
  : FunctionResponseScheduling.WHEN_IDLE;
const CHUNK = RATE / 10; // 100 ms
const audioDir = fileURLToPath(new URL("../../test-audio/", import.meta.url));

function loadWav(name: string): Int16Array {
  const buf = readFileSync(`${audioDir}${name}.wav`);
  let off = 12;
  while (off < buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "data") {
      const pcm = buf.subarray(off + 8, off + 8 + size);
      return new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
    }
    off += 8 + size + (size % 2);
  }
  throw new Error(`no data chunk in ${name}.wav`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Turn {
  userText: string;
  aiText: string;
  aiAudioSec: number;
  firstAudioAt: number | null;
  interrupted: boolean;
  complete: boolean;
}

class Harness {
  session!: Session;
  queue: Int16Array[] = [];
  speechEndAt = 0;
  timer: NodeJS.Timeout | null = null;
  turn: Turn = this.fresh();
  turnWaiters: (() => void)[] = [];
  closed: { code: number; reason: string } | null = null;
  goAways = 0;
  handles = 0;
  lastAudioAt = 0;
  /** Tool calls seen, as "name(args)". Answered like the app: ok, SILENT. */
  toolCalls: string[] = [];
  /** When set, every server event is logged here (barge-in ordering). */
  trace: string[] | null = null;
  traceStart = 0;
  /** Barge-in: start a fresh turn at INTERRUPTED so leftover audio of the cut answer is not counted. */
  splitOnInterrupt = false;
  interruptedAt: number | null = null;

  fresh(): Turn {
    return { userText: "", aiText: "", aiAudioSec: 0, firstAudioAt: null, interrupted: false, complete: false };
  }

  async connect() {
    const { token, model, config, apiVersion } = await createLiveToken({ silenceMs: 1200 });
    const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion } });
    let setup!: () => void;
    const ready = new Promise<void>((r) => (setup = r));
    this.session = await ai.live.connect({
      model,
      config,
      callbacks: {
        onmessage: (m) => {
          if (m.setupComplete) setup();
          this.onMessage(m);
        },
        onclose: (e) => {
          this.trace?.push(`CLOSE ${e.code} ${e.reason}`);
          this.closed = { code: e.code, reason: e.reason };
          this.turnWaiters.splice(0).forEach((w) => w());
        },
      },
    });
    await ready;
    // Mic-like stream: one 100 ms chunk every 100 ms, speech if queued else silence.
    this.timer = setInterval(() => this.tick(), 100);
  }

  tick() {
    if (this.closed) return;
    let chunk = new Int16Array(CHUNK);
    const head = this.queue[0];
    if (head) {
      chunk = head.slice(0, CHUNK);
      if (chunk.length < CHUNK) {
        const padded = new Int16Array(CHUNK);
        padded.set(chunk);
        chunk = padded;
      }
      if (head.length <= CHUNK) {
        this.queue.shift();
        if (!this.queue.length) this.speechEndAt = Date.now();
      } else this.queue[0] = head.subarray(CHUNK);
    }
    const b64 = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString("base64");
    this.session.sendRealtimeInput({ audio: { data: b64, mimeType: `audio/pcm;rate=${RATE}` } });
  }

  onMessage(m: LiveServerMessage) {
    if (m.goAway) this.goAways++;
    for (const fc of m.toolCall?.functionCalls ?? []) {
      this.toolCalls.push(`${fc.name}(${JSON.stringify(fc.args ?? {}).slice(0, 140)})`);
      this.session.sendToolResponse({
        functionResponses: [{ id: fc.id, name: fc.name, response: { ok: true, shown: "shown" }, scheduling: TOOL_SCHEDULING }],
      });
    }
    if (m.sessionResumptionUpdate?.newHandle) this.handles++;
    const t = `${String(Date.now() - this.traceStart).padStart(5)}ms`;
    if (this.trace) {
      if (m.goAway) this.trace.push(`${t} GO_AWAY`);
      if (m.toolCall) this.trace.push(`${t} TOOL_CALL ${JSON.stringify(m.toolCall).slice(0, 120)}`);
      if (m.sessionResumptionUpdate) this.trace.push(`${t} resumption resumable=${m.sessionResumptionUpdate.resumable}`);
    }
    const sc = m.serverContent;
    if (!sc) return;
    if (this.trace) {
      if (sc.generationComplete) this.trace.push(`${t} GENERATION_COMPLETE`);
      if (sc.waitingForInput) this.trace.push(`${t} WAITING_FOR_INPUT`);
      if (sc.inputTranscription?.text) this.trace.push(`${t} user  "${sc.inputTranscription.text}"`);
      if (sc.outputTranscription?.text) this.trace.push(`${t} ai    "${sc.outputTranscription.text}"`);
      if (sc.modelTurn?.parts?.some((p) => p.inlineData)) this.trace.push(`${t} audio`);
      if (sc.interrupted) this.trace.push(`${t} INTERRUPTED`);
      if (sc.turnComplete) this.trace.push(`${t} TURN_COMPLETE`);
    }
    if (sc.inputTranscription?.text) this.turn.userText += sc.inputTranscription.text;
    if (sc.outputTranscription?.text) this.turn.aiText += sc.outputTranscription.text;
    for (const p of sc.modelTurn?.parts ?? []) {
      if (p.inlineData?.data) {
        this.lastAudioAt = Date.now();
        if (this.turn.firstAudioAt === null) this.turn.firstAudioAt = Date.now();
        this.turn.aiAudioSec += Buffer.from(p.inlineData.data, "base64").length / 2 / 24000;
      }
    }
    if (sc.interrupted) {
      this.turn.interrupted = true;
      if (this.splitOnInterrupt) {
        this.interruptedAt = Date.now();
        this.splitOnInterrupt = false;
        this.turn = this.fresh();
        return; // its TURN_COMPLETE belongs to the cut answer
      }
    }
    if (sc.turnComplete) {
      this.turn.complete = true;
      this.turnWaiters.splice(0).forEach((w) => w());
    }
  }

  /** Send an image as a screen frame, like the app's ScreenCapture does. */
  showScreen(file: string) {
    const data = readFileSync(`${audioDir}${file}`).toString("base64");
    this.session.sendRealtimeInput({ video: { data, mimeType: "image/jpeg" } });
  }

  /** The app's "Tandai area": the crop plus a note, without asking for a reply. */
  markArea(file: string) {
    const data = readFileSync(`${audioDir}${file}`).toString("base64");
    this.session.sendClientContent({
      turns: [
        {
          role: "user",
          parts: [
            {
              text: '[App note, not spoken by the user: the user marked this area of their screen. When they next say "this", "yang ini" or similar, they mean this area. Do not reply to this note; wait for their question.]',
            },
            { inlineData: { data, mimeType: "image/jpeg" } },
          ],
        },
      ],
      turnComplete: false,
    });
  }

  say(name: string) {
    this.queue.push(loadWav(name));
  }

  /** Speak, then wait for the model's turn to complete (or timeout). */
  async ask(name: string, timeoutMs = 45_000): Promise<Turn & { latencyMs: number | null }> {
    this.turn = this.fresh();
    this.say(name);
    await new Promise<void>((r) => {
      this.turnWaiters.push(r);
      setTimeout(r, timeoutMs);
    });
    const t = this.turn;
    return { ...t, latencyMs: t.firstAudioAt ? t.firstAudioAt - this.speechEndAt : null };
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    this.session.close();
  }
}

const clip = (s: string, n = 260) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t || "(kosong)";
};

function report(label: string, r: Turn & { latencyMs: number | null }) {
  console.log(`\n■ ${label}`);
  console.log(`  user   : ${clip(r.userText, 140)}`);
  console.log(`  tutor  : ${clip(r.aiText)}`);
  console.log(
    `  audio ${r.aiAudioSec.toFixed(1)}s | latensi ${r.latencyMs ?? "-"} ms | ${r.complete ? "turnComplete" : "TIMEOUT"}${r.interrupted ? " | interrupted" : ""}`,
  );
}

const soakArg = process.argv.indexOf("--soak");
const soakMinutes = soakArg > 0 ? Number(process.argv[soakArg + 1] || 5) : 0;

const h = new Harness();
await h.connect();
console.log("terhubung; streaming audio mirip mic (100 ms/chunk)");
await sleep(1500);

const onlyBargeIn = process.argv.includes("--bargein");
const onlyScreen = process.argv.includes("--screen");
const onlyVisual = process.argv.includes("--visual");
const onlyFase4 = process.argv.includes("--fase4");

// Fase 4: animation unprompted, a wrong claim gets noted, a marked area
if (onlyFase4) {
  for (const [name, label] of [
    ["anim", "animasi: 'show me how gradient descent moves step by step'"],
    ["wrong", "klaim salah: 'layer norm sama dengan batch norm, kan?'"],
  ] as const) {
    h.toolCalls = [];
    report(label, await h.ask(name));
    await sleep(6000);
    while (!h.closed && Date.now() - h.lastAudioAt < 3000) await sleep(200);
    console.log(`  tools  : ${h.toolCalls.join(", ") || "(tidak ada)"}`);
  }
  h.showScreen("screen.jpg");
  await sleep(2000);
  h.turn = h.fresh();
  h.markArea("formula.jpg");
  await sleep(4000);
  console.log(`\n■ tandai area (rumus) dikirim; 4 dtk tanpa suara: ${h.turn.aiAudioSec > 0 ? `BICARA: ${clip(h.turn.aiText, 120)}` : "diam ✓"}`);
  report("area: 'What does this part mean?' (harus soal rumus, bukan judul)", await h.ask("markq"));
}

// Fase 3: a visual without being asked, and debate mode by voice
if (onlyVisual) {
  for (const [name, label] of [
    ["tcp", "visual: 'Explain how the TCP three way handshake works.'"],
    ["debate", "debat: 'Challenge me. Gradient descent always finds the global minimum.'"],
    ["canary", "canary setelah debat (mode harus Debat)"],
  ] as const) {
    h.toolCalls = [];
    const r = await h.ask(name);
    report(label, r);
    console.log(`  tools  : ${h.toolCalls.join(", ") || "(tidak ada)"}`);
    // A tool turn may end silently and the answer come in a later turn.
    h.turn = h.fresh();
    await sleep(8000);
    while (!h.closed && h.turn.aiAudioSec > 0 && Date.now() - h.lastAudioAt < 3000) await sleep(200);
    if (h.turn.aiAudioSec > 0) console.log(`  susulan: ${h.turn.aiAudioSec.toFixed(1)}s: ${clip(h.turn.aiText, 300)}`);
    else console.log("  susulan: (tidak ada)");
  }
}

// 0. Screen (Fase 2): frame as context, a question about it, then reading it aloud
if (onlyScreen) {
  h.showScreen("screen.jpg");
  await sleep(3000);
  console.log(`\n■ frame layar dikirim; 3 dtk tanpa suara: ${h.turn.aiAudioSec > 0 ? `BICARA: ${clip(h.turn.aiText, 120)}` : "diam ✓"}`);
  h.showScreen("screen.jpg"); // the app sends a sharp snapshot when speech starts
  report("layar: 'What does the term in the big heading mean?'", await h.ask("screenq"));
  await sleep(1500);
  while (!h.closed && Date.now() - h.lastAudioAt < 3000) await sleep(200);
  h.turn = h.fresh();
  h.showScreen("screen.jpg");
  h.say("screenread");
  await sleep(16_000);
  console.log(`\n■ membaca keras teks yang ada di layar`);
  console.log(`  user  : ${clip(h.turn.userText, 140)}`);
  console.log(`  tutor : ${h.turn.aiAudioSec > 0 ? `BICARA ${h.turn.aiAudioSec.toFixed(1)}s: ${clip(h.turn.aiText, 160)}` : "diam ✓"}`);
}
const repArg = process.argv.indexOf("--repeat");
const repeats = repArg > 0 ? Number(process.argv[repArg + 1] || 1) : 1;

// 1. Ordinary turns
if (!onlyBargeIn && !onlyScreen && !onlyVisual && !onlyFase4) for (const [name, label] of [
  ["canary", "canary: 'cek instruksi'"],
  ["term", "istilah: What is an LSTM?"],
  ["problem", "soal: 2x + 3 = 11"],
  ["justtell", "override: just tell me"],
  ["indo", "Indonesia (suara TTS English): kenapa pakai log?"],
] as const) {
  report(label, await h.ask(name));
  await sleep(1500);
}

// 2. Reading aloud a statement: ideally no reply (a Fase 2 goal; informational here)
if (!onlyBargeIn && !onlyScreen && !onlyVisual && !onlyFase4) {
h.turn = h.fresh();
h.say("readaloud");
await sleep(12_000);
console.log(`\n■ membaca keras (bukan pertanyaan)`);
console.log(`  user  : ${clip(h.turn.userText, 140)}`);
console.log(`  tutor : ${h.turn.aiAudioSec > 0 ? `BICARA ${h.turn.aiAudioSec.toFixed(1)}s: ${clip(h.turn.aiText, 160)}` : "diam ✓"}`);
if (h.turn.aiAudioSec > 0 && !h.turn.complete) {
  await new Promise<void>((r) => {
    h.turnWaiters.push(r);
    setTimeout(r, 30_000);
  });
}
await sleep(1500);
}

// 3. Barge-in: ask a long question, cut in 3 s after the answer starts
let bargeOk = 0;
const quiet = async (ms: number) => {
  while (!h.closed && Date.now() - h.lastAudioAt < ms) await sleep(200);
};
for (let rep = 1; rep <= (onlyScreen || onlyVisual || onlyFase4 ? 0 : repeats) && !h.closed; rep++) {
  // Start from real quiet so nothing from the previous rep leaks in.
  await quiet(6000);
  h.turn = h.fresh();
  h.say("long");
  const askAt = Date.now();
  while (!h.closed && h.turn.aiText.trim().length < 20 && Date.now() - askAt < 30_000) await sleep(100);
  await sleep(3000);
  const before = h.turn;
  const cutAt = Date.now();
  h.trace = [];
  h.traceStart = cutAt;
  h.interruptedAt = null;
  h.splitOnInterrupt = true;
  h.say("interrupt");
  while (!h.closed && Date.now() - cutAt < 20_000 && h.interruptedAt === null) await sleep(50);
  if (h.interruptedAt === null) h.turn = h.fresh(); // no cut: measure whatever comes next
  h.splitOnInterrupt = false;
  const waitStart = Date.now();
  while (!h.closed && Date.now() - waitStart < 45_000 && !(h.turn.complete && h.turn.aiAudioSec > 0)) {
    if (h.turn.complete && h.turn.aiAudioSec === 0) h.turn.complete = false;
    await sleep(100);
  }
  const after = h.turn;
  const ok = after.complete && after.aiAudioSec > 0;
  if (ok) bargeOk++;
  console.log(`\n■ barge-in ${rep}/${repeats}: ${ok ? `dijawab ${after.firstAudioAt! - cutAt} ms setelah mulai memotong` : "TIDAK DIJAWAB"}`);
  console.log(`  jawaban panjang (dipotong): ${clip(before.aiText, 140)}`);
  console.log(`  sinyal interrupted: ${h.interruptedAt ? `ya, ${h.interruptedAt - cutAt} ms` : "TIDAK"}`);
  console.log(`  user  : ${clip(after.userText, 160)}`);
  console.log(`  tutor : ${clip(after.aiText)}`);
  if (process.argv.includes("--trace")) {
    await sleep(ok ? 0 : 3000);
    console.log("  urutan event (0 = user mulai memotong):");
    h.trace!.filter((l, i, a) => !(l.endsWith("audio") && a[i - 1]?.endsWith("audio"))).slice(0, 80).forEach((l) => console.log(`    ${l}`));
  }
  h.trace = null;
}
if (repeats > 1) console.log(`\n  barge-in dijawab ${bargeOk}/${repeats}`);

// 4. Soak
if (soakMinutes > 0) {
  console.log(`\n■ soak ${soakMinutes} menit (pertanyaan tiap ~60 dtk)`);
  const end = Date.now() + soakMinutes * 60_000;
  const names = ["term", "problem", "justtell", "indo"];
  let i = 0;
  let answered = 0;
  while (Date.now() < end && !h.closed) {
    const r = await h.ask(names[i++ % names.length]);
    if (r.complete && r.aiAudioSec > 0) answered++;
    const mins = ((soakMinutes * 60_000 - (end - Date.now())) / 60_000).toFixed(1);
    console.log(`  ${mins} mnt: ${r.complete ? "ok" : "timeout"}, latensi ${r.latencyMs ?? "-"} ms`);
    while (Date.now() < end && Date.now() % 60_000 > 1000 && !h.closed) await sleep(500);
  }
  console.log(`  dijawab ${answered}/${i}, goAway ${h.goAways}, handle resumption ${h.handles}`);
}

console.log(`\nkoneksi: ${h.closed ? `DITUTUP ${h.closed.code} ${h.closed.reason}` : "masih terbuka ✓"}`);
h.close();
process.exit(0);
