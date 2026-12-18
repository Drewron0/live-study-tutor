import {
  FunctionResponseScheduling,
  GoogleGenAI,
  type FunctionCall,
  type LiveConnectConfig,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import { MicInput, INPUT_MIME } from "./audio-in";
import { SpeakerOutput } from "./audio-out";
import { FRAME_MIME, ScreenCapture } from "./screen";
import type { AreaFraction } from "./frame-diff";
import { SpeechOnset } from "./speech-onset";
import { runTool, type Confusion, type Mode, type ToolContext } from "./tools";
import type { Visual } from "./visuals";
import { appendChunk, finalizeAll, type TranscriptEntry } from "./transcript";

export type Status = "idle" | "connecting" | "listening" | "speaking" | "reconnecting" | "error";
export type { Mode };
/** off: not shared. on: the tutor sees it. paused: shared but nothing is sent. */
export type ScreenState = "off" | "on" | "paused";

export interface Settings {
  voice: string;
  silenceMs: number;
  /** How often the shared screen is checked for changes. */
  screenIntervalMs: number;
  /** Only send voice while Space / the mic button is held. */
  pushToTalk: boolean;
}

export interface TutorState {
  status: Status;
  transcript: TranscriptEntry[];
  micMuted: boolean;
  mode: Mode;
  screen: ScreenState;
  /** Push-to-talk key is held. */
  talking: boolean;
  /** Everything the tutor has shown this session, oldest first. */
  visuals: Visual[];
  /** Visual on screen; -1 = panel cleared. */
  visualIndex: number;
  /** Noted by the tutor (mark_confusion), for the recap. */
  confusions: Confusion[];
  error: string | null;
}

interface TokenResponse {
  token: string;
  model: string;
  config: LiveConnectConfig;
  apiVersion: string;
  error?: string;
}

const MAX_RECONNECT_ATTEMPTS = 8;

export class TutorSession {
  state: TutorState = {
    status: "idle",
    transcript: [],
    micMuted: false,
    mode: "tutor",
    screen: "off",
    talking: false,
    visuals: [],
    visualIndex: -1,
    confusions: [],
    error: null,
  };

  private listeners = new Set<(s: TutorState) => void>();
  private mic: MicInput | null = null;
  private speaker: SpeakerOutput | null = null;
  private screen: ScreenCapture | null = null;
  private onset = new SpeechOnset();
  private session: Session | null = null;
  /** Bumped on every (re)connect so callbacks from a dead socket are ignored. */
  private generation = 0;
  private ready = false;
  private modePending = false;
  private stopping = false;
  private resumeHandle: string | null = null;
  private suppressAudio = false;
  private aiPlaying = false;
  private reconnecting = false;
  private wasReady = false;

  constructor(private settings: Settings) {}

  subscribe(fn: (s: TutorState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<TutorState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn(this.state));
  }

  updateSettings(settings: Settings) {
    // Voice/VAD apply on the next (re)connect; screen and push-to-talk now.
    this.settings = settings;
    this.screen?.setInterval(settings.screenIntervalMs);
    if (this.mic) this.mic.gated = settings.pushToTalk && !this.state.talking;
  }

  async start(): Promise<void> {
    if (this.state.status !== "idle" && this.state.status !== "error") return;
    this.stopping = false;
    this.resumeHandle = null;
    this.modePending = this.state.mode === "kuis";
    this.suppressAudio = false;
    this.set({ status: "connecting", error: null, transcript: [], confusions: [], visuals: [], visualIndex: -1 });
    try {
      // Screen first: the picker needs the click's user activation, which the
      // awaits below would use up. Declining it keeps a voice-only session.
      await this.startScreen();
      // Audio devices first: the Live session's inactivity timer starts at
      // setup, so do not open it while the permission prompt is showing.
      this.speaker = new SpeakerOutput((playing) => this.onPlaying(playing));
      await this.speaker.start();
      this.mic = new MicInput((chunk) => {
        if (!this.ready || !this.session) return;
        this.session.sendRealtimeInput({ audio: { data: chunk.base64, mimeType: INPUT_MIME } });
        // The user started talking: show the tutor exactly what they are looking at.
        if (this.onset.push(chunk.level)) this.screen?.snapshot();
      });
      this.mic.muted = this.state.micMuted;
      this.mic.gated = this.settings.pushToTalk;
      await this.mic.start();
      await this.connect();
    } catch (err) {
      this.fail(err);
    }
  }

  stop(): void {
    this.stopping = true;
    this.generation++;
    this.ready = false;
    try {
      this.session?.close();
    } catch {
      /* already closed */
    }
    this.session = null;
    this.mic?.stop();
    this.speaker?.stop();
    this.screen?.stop();
    this.mic = null;
    this.speaker = null;
    this.screen = null;
    this.aiPlaying = false;
    this.set({ status: "idle", screen: "off", talking: false, transcript: finalizeAll(this.state.transcript) });
  }

  /** Share (or re-share) the screen. Call from a click: the browser shows a picker. */
  async shareScreen(): Promise<void> {
    await this.startScreen();
  }

  setScreenPaused(paused: boolean): void {
    if (!this.screen) return;
    this.screen.setPaused(paused);
    this.set({ screen: paused ? "paused" : "on" });
  }

  stopScreen(): void {
    this.screen?.stop();
    this.screen = null;
    this.set({ screen: "off" });
  }

  /** The shared screen's stream, for the on-page preview. */
  screenStream(): MediaStream | null {
    return this.screen?.stream ?? null;
  }

  /** Push-to-talk: open the mic while held. */
  setTalking(held: boolean): void {
    if (!this.settings.pushToTalk || !this.mic || held === this.state.talking) return;
    this.mic.gated = !held;
    this.set({ talking: held });
    if (held) {
      // Holding the key means "my turn": cut the tutor off and show the screen.
      if (this.aiPlaying) this.stopSpeaking();
      this.screen?.snapshot();
    } else if (this.ready && this.session) {
      // Released: end the user's turn now instead of waiting for silence.
      this.session.sendRealtimeInput({ audioStreamEnd: true });
    }
  }

  private async startScreen(): Promise<void> {
    if (this.screen || !ScreenCapture.supported()) return;
    const screen = new ScreenCapture(
      (data) => {
        if (this.ready && this.session) this.session.sendRealtimeInput({ video: { data, mimeType: FRAME_MIME } });
      },
      () => {
        if (this.screen === screen) this.screen = null;
        this.set({ screen: "off" });
      },
      { intervalMs: this.settings.screenIntervalMs },
    );
    try {
      await screen.start();
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "AbortError") return; // picker cancelled
      throw err;
    }
    this.screen = screen;
    this.set({ screen: "on" });
  }

  /** Live audio levels for visuals; poll per animation frame. */
  levels(): { mic: number; ai: number } {
    return { mic: this.mic?.level ?? 0, ai: this.speaker?.level ?? 0 };
  }

  /** Esc: silence the tutor now and drop the rest of this answer. */
  stopSpeaking(): void {
    this.speaker?.clear();
    this.suppressAudio = true;
    this.set({ transcript: finalizeAll(this.state.transcript, true) });
  }

  setMicMuted(muted: boolean): void {
    if (this.mic) this.mic.muted = muted;
    this.set({ micMuted: muted });
  }

  /** Start over: transcript and the confusion notes belong together. */
  clearTranscript(): void {
    this.set({ transcript: [], confusions: [] });
  }

  /** Mode picked in the UI: tell the model without asking it to reply. */
  setMode(mode: Mode): void {
    if (mode === this.state.mode) return;
    this.set({ mode });
    this.modePending = true;
    this.sendPendingMode();
  }

  private sendPendingMode(): void {
    if (this.modePending && this.ready && this.session) {
      this.modePending = false;
      const mode = this.state.mode;
      const quiz = mode === "kuis";
      if (quiz) this.screen?.snapshot();
      this.session.sendClientContent({
        turns: [{ role: "user", parts: [{ text: quiz
          ? "Start Quiz mode now. Ask the first question aloud about the current material. If there is no topic yet, ask which topic I want. Wait for my answer."
          : `[App note: switch to ${mode}. Do not reply to this note.]` }] }],
        turnComplete: quiz,
      });
    }
  }

  /**
   * The user marked part of the screen: send that crop, sharp, with a note
   * that "this" now means it. The note does not ask for a reply; the
   * question comes by voice. Returns false when nothing could be sent.
   */
  markArea(area: AreaFraction): boolean {
    const data = this.screen?.crop(area);
    if (!data || !this.ready || !this.session) return false;
    this.session.sendClientContent({
      turns: [
        {
          role: "user",
          parts: [
            {
              text: "[App note, not spoken by the user: the user marked this area of their screen. When they next say \"this\", \"yang ini\" or similar, they mean this area. Do not reply to this note; wait for their question.]",
            },
            { inlineData: { data, mimeType: FRAME_MIME } },
          ],
        },
      ],
      turnComplete: false,
    });
    return true;
  }

  /** Browse the visual history (or -1 to hide the panel). */
  showVisual(index: number): void {
    if (index < -1 || index >= this.state.visuals.length) return;
    this.set({ visualIndex: index });
  }

  private tools: ToolContext = {
    setMode: (mode) => this.set({ mode }),
    addConfusion: (c) => this.set({ confusions: [...this.state.confusions, c] }),
    addVisual: (v) => {
      const visuals = [...this.state.visuals, v];
      this.set({ visuals, visualIndex: visuals.length - 1 });
    },
    updateVisual: (id, patch) =>
      this.set({ visuals: this.state.visuals.map((v) => (v.id === id ? ({ ...v, ...patch } as Visual) : v)) }),
    clearVisual: () => this.set({ visualIndex: -1 }),
  };

  private handleToolCall(call: FunctionCall) {
    const result = runTool(call, this.tools);
    if (!this.session) return;
    if (!result.ok) console.warn(`[tool] ${call.name} gagal:`, result.reason);
    this.session.sendToolResponse({
      functionResponses: [
        {
          id: call.id,
          name: call.name,
          response: result,
          // The model often ends its turn after a tool call and waits for this
          // reply; WHEN_IDLE lets it continue speaking then, without ever
          // interrupting speech already in progress. (SILENT left it mute.)
          scheduling: FunctionResponseScheduling.WHEN_IDLE,
        },
      ],
    });
  }

  // ---------------------------------------------------------------------------

  private async connect(): Promise<void> {
    const gen = ++this.generation;
    this.ready = false;
    const res = await fetch("/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        voice: this.settings.voice,
        silenceMs: this.settings.silenceMs,
        mode: this.state.mode,
        resumeHandle: this.resumeHandle ?? undefined,
      }),
    });
    const tok = (await res.json()) as TokenResponse;
    if (!res.ok || !tok.token) throw new Error(tok.error || `Token gagal (HTTP ${res.status})`);
    if (gen !== this.generation) return;

    const ai = new GoogleGenAI({ apiKey: tok.token, httpOptions: { apiVersion: tok.apiVersion } });
    const session = await ai.live.connect({
      model: tok.model,
      // Same config the server locked into the token (incl. systemInstruction).
      config: tok.config,
      callbacks: {
        onmessage: (msg) => {
          if (gen === this.generation) this.onMessage(msg);
        },
        onerror: (e) => {
          if (gen === this.generation) console.error("[live] error", e);
        },
        onclose: (e) => {
          if (gen === this.generation) this.onClose(e);
        },
      },
    });
    if (gen !== this.generation) {
      session.close();
      return;
    }
    this.session = session;
    this.sendPendingMode();
  }

  private onMessage(msg: LiveServerMessage) {
    if (msg.setupComplete) {
      this.ready = true;
      // New connection: make sure it sees the current screen.
      this.screen?.invalidate();
      this.sendPendingMode();
      this.set({ status: this.aiPlaying ? "speaking" : "listening" });
    }

    if (msg.sessionResumptionUpdate?.resumable && msg.sessionResumptionUpdate.newHandle) {
      this.resumeHandle = msg.sessionResumptionUpdate.newHandle;
    }

    for (const call of msg.toolCall?.functionCalls ?? []) this.handleToolCall(call);

    if (msg.goAway) {
      console.info("[live] goAway, timeLeft", msg.goAway.timeLeft);
      void this.reconnect();
    }

    const sc = msg.serverContent;
    if (!sc) return;

    if (sc.interrupted) {
      // User barged in: stop playback immediately.
      this.speaker?.clear();
      this.set({ transcript: finalizeAll(this.state.transcript, true) });
    }

    if (sc.inputTranscription?.text) {
      // New user speech: a fresh answer may follow, so stop suppressing.
      this.suppressAudio = false;
      this.set({ transcript: appendChunk(this.state.transcript, "user", sc.inputTranscription.text) });
    }

    if (!this.suppressAudio) {
      for (const part of sc.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) this.speaker?.enqueueBase64(part.inlineData.data);
      }
      if (sc.outputTranscription?.text) {
        this.set({ transcript: appendChunk(this.state.transcript, "ai", sc.outputTranscription.text) });
      }
    }

    if (sc.turnComplete) {
      this.suppressAudio = false;
      this.set({ transcript: finalizeAll(this.state.transcript) });
    }
  }

  private onClose(e: CloseEvent) {
    this.wasReady = this.ready;
    this.ready = false;
    this.session = null;
    if (this.stopping) return;
    console.warn(`[live] closed ${e.code} ${e.reason}`);
    const quota = /quota|RESOURCE_EXHAUSTED/i.test(e.reason || "");
    if (!quota && (this.resumeHandle || this.wasReady)) {
      // With a handle the conversation resumes; without one it restarts
      // fresh, which still beats dropping the user out of the session.
      void this.reconnect();
    } else {
      this.fail(new Error(`Koneksi ditutup (${e.code}) ${e.reason || ""}`.trim()));
    }
  }

  private async reconnect(): Promise<void> {
    if (this.reconnecting || this.stopping) return;
    this.reconnecting = true;
    this.set({ status: "reconnecting" });
    const old = this.session;
    this.session = null;
    this.generation++; // ignore the old socket's remaining callbacks
    try {
      old?.close();
    } catch {
      /* ignore */
    }
    try {
      for (let attempt = 0; attempt < MAX_RECONNECT_ATTEMPTS && !this.stopping; attempt++) {
        await waitOnline();
        if (this.stopping) return;
        try {
          await this.connect();
          return;
        } catch (err) {
          console.warn(`[live] reconnect attempt ${attempt + 1} failed`, err);
          if (/quota|RESOURCE_EXHAUSTED|429/i.test(String(err))) throw err;
          // A stale handle can keep failing; after two tries start fresh.
          if (attempt === 1) this.resumeHandle = null;
          await new Promise((r) => setTimeout(r, Math.min(8000, 500 * 2 ** attempt)));
        }
      }
      if (!this.stopping) this.fail(new Error("Gagal menyambung ulang ke Gemini Live"));
    } catch (err) {
      if (!this.stopping) this.fail(err);
    } finally {
      this.reconnecting = false;
    }
  }

  private onPlaying(playing: boolean) {
    this.aiPlaying = playing;
    if (this.state.status === "listening" || this.state.status === "speaking") {
      this.set({ status: playing ? "speaking" : "listening" });
    }
  }

  private fail(err: unknown) {
    console.error("[live]", err);
    const message = friendlyError(err);
    this.stop();
    this.set({ status: "error", error: message });
  }
}

/** Resolves when the browser reports a network connection. */
function waitOnline(): Promise<void> {
  if (typeof navigator === "undefined" || navigator.onLine) return Promise.resolve();
  return new Promise((r) => window.addEventListener("online", () => r(), { once: true }));
}

/** Turn browser/API errors into one actionable sentence. */
export function friendlyError(err: unknown): string {
  const name = err instanceof DOMException || err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Mikrofon diblokir. Izinkan mic untuk situs ini, lalu tekan Mulai lagi.";
  }
  if (name === "NotFoundError") return "Mikrofon tidak ditemukan. Sambungkan mic, lalu tekan Mulai lagi.";
  if (name === "NotReadableError") return "Mikrofon sedang dipakai aplikasi lain. Tutup aplikasinya, lalu coba lagi.";
  const text = err instanceof Error ? err.message : String(err);
  if (/quota|RESOURCE_EXHAUSTED|429/i.test(text)) {
    return "Kuota Gemini API habis. Cek plan dan billing di AI Studio, atau tunggu kuotanya pulih.";
  }
  if (err instanceof TypeError && /fetch/i.test(err.message)) {
    return "Server lokal tidak menjawab. Jalankan npm run dev, lalu coba lagi.";
  }
  return err instanceof Error ? err.message : String(err);
}
