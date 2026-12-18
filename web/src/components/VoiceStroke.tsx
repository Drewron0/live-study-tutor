import { useEffect, useRef } from "react";
import type { Status } from "../live/session";
import "./VoiceStroke.css";

interface Props {
  status: Status;
  /** Polled every animation frame. */
  getLevels: () => { mic: number; ai: number };
}

const SAMPLES = 72;

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** RMS (speech ≈ 0.02–0.2) → 0..1 with a perceptual curve. */
function amplitude(rms: number): number {
  return Math.min(1, Math.sqrt(rms) * 1.8);
}

/**
 * A highlighter stroke drawn right-to-left by whoever is talking: sage for the
 * learner, marker yellow for the tutor. Flat and quiet when nobody speaks.
 */
export function VoiceStroke({ status, getLevels }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const levelsRef = useRef(getLevels);
  levelsRef.current = getLevels;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const history = new Float32Array(SAMPLES);
    const colors = { sage: cssVar("--sage"), marker: cssVar("--marker"), line: cssVar("--line") };
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let frame = 0;
    let smooth = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const draw = () => {
      const s = statusRef.current;
      const { mic, ai } = levelsRef.current();
      const speaking = s === "speaking";
      const live = s === "listening" || s === "speaking";
      const target = live ? amplitude(speaking ? ai : mic) : 0;
      // rise fast, fall slowly: reads as breath, not jitter
      smooth += (target - smooth) * (target > smooth ? 0.25 : 0.08);

      if (!reduceMotion && frame++ % 2 === 0) {
        history.copyWithin(0, 1);
        history[SAMPLES - 1] = smooth;
      }

      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const mid = h / 2;
      const base = 1.5;
      const maxHalf = h * 0.3;
      const step = w / (SAMPLES - 1);
      const color = !live ? colors.line : speaking ? colors.marker : colors.sage;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      ctx.beginPath();
      // top edge left→right, then bottom edge right→left
      // spatial smoothing (5-tap) so the edge is a soft curve, not a saw
      const at = (i: number) => history[Math.max(0, Math.min(SAMPLES - 1, i))];
      const soft = (i: number) => (at(i - 2) + 2 * at(i - 1) + 3 * at(i) + 2 * at(i + 1) + at(i + 2)) / 9;
      const half = (i: number) => base + (reduceMotion ? smooth : soft(i)) * maxHalf;
      ctx.moveTo(0, mid - half(0));
      for (let i = 1; i < SAMPLES; i++) {
        const x0 = (i - 1) * step;
        const x1 = i * step;
        ctx.quadraticCurveTo(x0, mid - half(i - 1), (x0 + x1) / 2, mid - (half(i - 1) + half(i)) / 2);
      }
      ctx.lineTo(w, mid - half(SAMPLES - 1));
      ctx.lineTo(w, mid + half(SAMPLES - 1));
      for (let i = SAMPLES - 2; i >= 0; i--) {
        const x0 = (i + 1) * step;
        const x1 = i * step;
        ctx.quadraticCurveTo(x0, mid + half(i + 1), (x0 + x1) / 2, mid + (half(i + 1) + half(i)) / 2);
      }
      ctx.lineTo(0, mid + half(0));
      ctx.closePath();
      ctx.globalAlpha = live ? 0.9 : 1;
      ctx.fill();

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="voice-stroke" aria-hidden />;
}
