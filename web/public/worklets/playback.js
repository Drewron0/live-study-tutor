// Playback queue for model audio. Messages in:
//   Float32Array        → append samples
//   { type: "clear" }   → drop everything queued (barge-in / Esc)
// Messages out: { playing, level } on start/stop transitions and ~every 40 ms
// while playing (level = RMS 0..1, for the voice visual).
const LEVEL_EVERY = 8; // render quanta (128 frames each)

class PlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = [];
    this.readOffset = 0;
    this.playing = false;
    this.sumSq = 0;
    this.frames = 0;
    this.quanta = 0;
    this.port.onmessage = (e) => {
      const data = e.data;
      if (data instanceof Float32Array) {
        this.queue.push(data);
      } else if (data && data.type === "clear") {
        this.queue = [];
        this.readOffset = 0;
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    let written = 0;
    while (written < out.length && this.queue.length > 0) {
      const head = this.queue[0];
      const n = Math.min(out.length - written, head.length - this.readOffset);
      out.set(head.subarray(this.readOffset, this.readOffset + n), written);
      written += n;
      this.readOffset += n;
      if (this.readOffset >= head.length) {
        this.queue.shift();
        this.readOffset = 0;
      }
    }
    if (written < out.length) out.fill(0, written);

    for (let i = 0; i < written; i++) this.sumSq += out[i] * out[i];
    this.frames += out.length;
    this.quanta++;

    const nowPlaying = written > 0;
    if (nowPlaying !== this.playing || this.quanta >= LEVEL_EVERY) {
      this.playing = nowPlaying;
      this.port.postMessage({ playing: nowPlaying, level: Math.sqrt(this.sumSq / this.frames) });
      this.sumSq = 0;
      this.frames = 0;
      this.quanta = 0;
    }
    return true;
  }
}

registerProcessor("playback-processor", PlaybackProcessor);
