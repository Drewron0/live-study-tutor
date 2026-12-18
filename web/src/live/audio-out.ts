import { base64ToInt16, pcm16ToFloat } from "./pcm";

export const OUTPUT_RATE = 24000;

/** Plays the model's 24 kHz PCM16 audio; `clear()` cuts it off instantly. */
export class SpeakerOutput {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;

  /** Latest output RMS level, 0..1. Read it per frame; it is not an event. */
  level = 0;
  private playing = false;

  constructor(private onPlayingChange: (playing: boolean) => void) {}

  async start(): Promise<void> {
    this.ctx = new AudioContext({ sampleRate: OUTPUT_RATE });
    await this.ctx.audioWorklet.addModule("/worklets/playback.js");
    this.node = new AudioWorkletNode(this.ctx, "playback-processor", { outputChannelCount: [1] });
    this.node.port.onmessage = (e: MessageEvent<{ playing: boolean; level: number }>) => {
      this.level = e.data.level;
      if (e.data.playing !== this.playing) {
        this.playing = e.data.playing;
        this.onPlayingChange(this.playing);
      }
    };
    this.node.connect(this.ctx.destination);
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  enqueueBase64(b64: string): void {
    if (!this.node) return;
    const samples = pcm16ToFloat(base64ToInt16(b64));
    this.node.port.postMessage(samples, [samples.buffer]);
  }

  clear(): void {
    this.level = 0;
    this.node?.port.postMessage({ type: "clear" });
  }

  stop(): void {
    this.node?.disconnect();
    void this.ctx?.close();
    this.node = null;
    this.ctx = null;
  }
}
