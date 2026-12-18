import { floatTo16BitPCM, int16ToBase64, resample, rms } from "./pcm";

export const INPUT_RATE = 16000;
export const INPUT_MIME = `audio/pcm;rate=${INPUT_RATE}`;

export interface MicChunk {
  /** base64 PCM16 mono 16 kHz */
  base64: string;
  /** RMS level of the chunk, 0..1 (for the meter / local VAD later) */
  level: number;
}

/**
 * Microphone → AudioWorklet → PCM16 16 kHz. Echo cancellation and noise
 * suppression are requested so the tutor's voice from the speakers is not
 * heard as the user talking.
 */
export class MicInput {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  muted = false;
  /** Push-to-talk: closed gate = the model hears silence until the key is held. */
  gated = false;
  /** Latest mic RMS level, 0..1 (0 while muted). */
  level = 0;

  constructor(private onChunk: (chunk: MicChunk) => void) {}

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.ctx = new AudioContext();
    await this.ctx.audioWorklet.addModule("/worklets/capture.js");
    const source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, "capture-processor");
    const rate = this.ctx.sampleRate;
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const block = resample(e.data, rate, INPUT_RATE);
      // When muted, keep streaming silence so the Live session does not hit
      // the 120 s client-inactivity timeout.
      const silent = this.muted || this.gated;
      if (silent) block.fill(0);
      this.level = silent ? 0 : rms(block);
      this.onChunk({ base64: int16ToBase64(floatTo16BitPCM(block)), level: this.level });
    };
    source.connect(this.node);
    // Not connected to destination: we never want to hear ourselves.
  }

  stop(): void {
    this.node?.port.close();
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.node = null;
    this.stream = null;
    this.ctx = null;
  }
}
