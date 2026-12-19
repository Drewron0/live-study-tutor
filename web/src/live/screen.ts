import { THUMB_H, THUMB_W, areaToPixels, fitWithin, hasChanged, toLuma, type AreaFraction } from "./frame-diff";

export const FRAME_MIME = "image/jpeg";
/** Idle frames: enough to know what is open, cheap in tokens. */
const IDLE_MAX = 1024;
/** Snapshot when the user starts talking: small text must be readable. */
const SNAPSHOT_MAX = 1600;

export interface ScreenOptions {
  /** How often the screen is checked for changes. */
  intervalMs: number;
}

/**
 * Screen share → adaptive JPEG frames. Checks the screen every `intervalMs`
 * and sends a ~1024 px frame only when it changed; `snapshot()` sends a
 * sharper ~1600 px frame immediately (used when the user starts talking).
 */
type NativeWebView = {
  postMessage(message: string): void;
  addEventListener(type: "message", listener: (e: { data: unknown }) => void): void;
  removeEventListener(type: "message", listener: (e: { data: unknown }) => void): void;
};

function desktopWebView(): NativeWebView | undefined {
  return (window as Window & { chrome?: { webview?: NativeWebView } }).chrome?.webview;
}

export class ScreenCapture {
  stream: MediaStream | null = null;
  paused = false;
  private video: HTMLVideoElement | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nativeTimer: ReturnType<typeof setInterval> | null = null;
  private nativeCanvas: HTMLCanvasElement | null = null;
  private lastSent: Uint8Array | null = null;
  private thumb = document.createElement("canvas");
  private frame = document.createElement("canvas");

  constructor(
    private onFrame: (base64Jpeg: string) => void,
    private onEnded: () => void,
    private opts: ScreenOptions,
  ) {
    this.thumb.width = THUMB_W;
    this.thumb.height = THUMB_H;
  }

  static supported(): boolean {
    return (typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia) || !!desktopWebView();
  }

  /** Must be called from a user gesture (the browser or desktop host shows its picker). */
  async start(): Promise<void> {
    const wv = desktopWebView();
    if (wv) {
      await this.startNative(wv);
      return;
    }
    this.stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 5, max: 10 } },
      audio: false,
    });
    const track = this.stream.getVideoTracks()[0];
    // The browser's own "Stop sharing" button ends the track.
    track.addEventListener("ended", () => {
      this.stop();
      this.onEnded();
    });
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = this.stream;
    await video.play();
    this.video = video;
    this.lastSent = null;
    this.restartTimer();
  }

  private async startNative(wv: NativeWebView): Promise<void> {
    const picked = await new Promise<boolean>((resolve) => {
      const onMsg = (e: { data: unknown }) => {
        if (e.data === "screen-picked" || e.data === "screen-cancelled") {
          wv.removeEventListener("message", onMsg);
          resolve(e.data === "screen-picked");
        }
      };
      wv.addEventListener("message", onMsg);
      wv.postMessage("pick-screen");
    });
    if (!picked) throw new DOMException("Cancelled", "AbortError");

    const canvas = document.createElement("canvas");
    this.nativeCanvas = canvas;
    const ok = await this.pullNativeFrame(canvas);
    if (!ok) {
      wv.postMessage("stop-screen");
      throw new DOMException("Capture failed", "AbortError");
    }
    this.stream = canvas.captureStream(5);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = this.stream;
    await video.play();
    this.video = video;
    this.lastSent = null;
    this.nativeTimer = setInterval(() => {
      if (!this.paused) void this.pullNativeFrame(canvas);
    }, Math.min(this.opts.intervalMs, 400));
    this.restartTimer();
  }

  private async pullNativeFrame(canvas: HTMLCanvasElement): Promise<boolean> {
    try {
      const res = await fetch(`/__desktop_frame.jpg?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) {
        if (res.status === 410 && this.nativeTimer) {
          this.stop();
          this.onEnded();
        }
        return false;
      }
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
        canvas.width = bmp.width;
        canvas.height = bmp.height;
      }
      canvas.getContext("2d")!.drawImage(bmp, 0, 0);
      bmp.close();
      return true;
    } catch {
      return false;
    }
  }

  setInterval(ms: number): void {
    this.opts.intervalMs = ms;
    if (this.timer) this.restartTimer();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    // After a pause the model's view is stale: send the next check regardless.
    if (!paused) this.lastSent = null;
  }

  /** Send a fresh frame on the next check even if nothing changed (e.g. after reconnect). */
  invalidate(): void {
    this.lastSent = null;
  }

  /** Send a sharp frame now. */
  snapshot(): void {
    if (!this.ready()) return;
    this.lastSent = this.luma();
    this.emit(SNAPSHOT_MAX, 0.85);
  }

  /**
   * The marked area at full source resolution (capped at SNAPSHOT_MAX), as
   * base64 JPEG; null when paused or not ready. Not sent here: the caller
   * sends it together with a note saying what it is.
   */
  crop(area: AreaFraction): string | null {
    if (!this.ready()) return null;
    const v = this.video!;
    const { sx, sy, sw, sh } = areaToPixels(area, v.videoWidth, v.videoHeight);
    const { width, height } = fitWithin(sw, sh, SNAPSHOT_MAX);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(v, sx, sy, sw, sh, 0, 0, width, height);
    const url = canvas.toDataURL(FRAME_MIME, 0.9);
    return url.slice(url.indexOf(",") + 1);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.nativeTimer) clearInterval(this.nativeTimer);
    this.timer = null;
    this.nativeTimer = null;
    if (this.nativeCanvas) {
      desktopWebView()?.postMessage("stop-screen");
      this.nativeCanvas = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.video) this.video.srcObject = null;
    this.stream = null;
    this.video = null;
    this.lastSent = null;
  }

  private restartTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.check(), this.opts.intervalMs);
    this.check();
  }

  private ready(): boolean {
    return !!this.video && !this.paused && this.video.videoWidth > 0;
  }

  private check() {
    if (!this.ready()) return;
    const luma = this.luma();
    if (!hasChanged(this.lastSent, luma)) return;
    this.lastSent = luma;
    this.emit(IDLE_MAX, 0.75);
  }

  private luma(): Uint8Array {
    const ctx = this.thumb.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(this.video!, 0, 0, THUMB_W, THUMB_H);
    return toLuma(ctx.getImageData(0, 0, THUMB_W, THUMB_H).data);
  }

  private emit(max: number, quality: number) {
    const v = this.video!;
    const { width, height } = fitWithin(v.videoWidth, v.videoHeight, max);
    this.frame.width = width;
    this.frame.height = height;
    this.frame.getContext("2d")!.drawImage(v, 0, 0, width, height);
    const url = this.frame.toDataURL(FRAME_MIME, quality);
    this.onFrame(url.slice(url.indexOf(",") + 1));
  }
}
