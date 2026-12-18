export interface OnsetOptions {
  /** Mic RMS (0..1) above which a chunk counts as voice. */
  threshold?: number;
  /** Consecutive voiced chunks (100 ms each) needed to call it speech. */
  minChunks?: number;
  /** Minimum time between two onsets. */
  cooldownMs?: number;
}

/**
 * Local voice-onset detector on mic levels. Used to grab a sharp screen
 * snapshot the moment the user starts talking, before the server's VAD ends
 * their turn. False positives only cost one extra frame.
 */
export class SpeechOnset {
  private voiced = 0;
  private lastOnset = -Infinity;
  private readonly threshold: number;
  private readonly minChunks: number;
  private readonly cooldownMs: number;

  constructor(opts: OnsetOptions = {}) {
    this.threshold = opts.threshold ?? 0.02;
    this.minChunks = opts.minChunks ?? 2;
    this.cooldownMs = opts.cooldownMs ?? 4000;
  }

  /** Feed one chunk's level; returns true exactly when speech starts. */
  push(level: number, now = Date.now()): boolean {
    this.voiced = level >= this.threshold ? this.voiced + 1 : 0;
    if (this.voiced === this.minChunks && now - this.lastOnset >= this.cooldownMs) {
      this.lastOnset = now;
      return true;
    }
    return false;
  }
}
