import { describe, expect, it } from "vitest";
import { changedFraction, fitWithin, hasChanged, toLuma } from "./frame-diff";
import { areaToPixels, dragToArea } from "./frame-diff";
import { SpeechOnset } from "./speech-onset";

describe("fitWithin", () => {
  it("scales the longer side down to max", () => {
    expect(fitWithin(3200, 1800, 1600)).toEqual({ width: 1600, height: 900 });
    expect(fitWithin(1080, 1920, 1024)).toEqual({ width: 576, height: 1024 });
  });
  it("never upscales", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});

describe("frame change", () => {
  const gray = (n: number, v: number) => new Uint8Array(n).fill(v);

  it("converts RGBA to luma", () => {
    expect([...toLuma(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))]).toEqual([255, 0]);
  });
  it("first frame always counts as changed", () => {
    expect(hasChanged(null, gray(100, 0))).toBe(true);
  });
  it("ignores tiny noise and a few pixels", () => {
    const a = gray(14400, 100);
    const b = a.slice();
    for (let i = 0; i < 20; i++) b[i] = 255; // caret-sized change
    b[500] = 110; // below pixel threshold
    expect(hasChanged(a, b)).toBe(false);
  });
  it("detects a real change", () => {
    const a = gray(14400, 100);
    const b = a.slice();
    for (let i = 0; i < 200; i++) b[i] = 255;
    expect(changedFraction(a, b)).toBeCloseTo(200 / 14400);
    expect(hasChanged(a, b)).toBe(true);
  });
});

describe("SpeechOnset", () => {
  it("fires once after two voiced chunks", () => {
    const d = new SpeechOnset();
    expect(d.push(0.1, 0)).toBe(false);
    expect(d.push(0.1, 100)).toBe(true);
    expect(d.push(0.1, 200)).toBe(false);
  });
  it("ignores a single spike", () => {
    const d = new SpeechOnset();
    expect([d.push(0.2, 0), d.push(0, 100), d.push(0.2, 200), d.push(0, 300)]).toEqual([false, false, false, false]);
  });
  it("respects the cooldown", () => {
    const d = new SpeechOnset({ cooldownMs: 4000 });
    d.push(0.1, 0);
    expect(d.push(0.1, 100)).toBe(true);
    d.push(0, 200);
    d.push(0.1, 1000);
    expect(d.push(0.1, 1100)).toBe(false);
    d.push(0, 1200);
    d.push(0.1, 5000);
    expect(d.push(0.1, 5100)).toBe(true);
  });
});

describe("area marking", () => {
  it("normalises a drag in any direction and clamps to the frame", () => {
    expect(dragToArea(0.6, 0.5, 0.2, 0.1)).toEqual({ x: 0.2, y: 0.1, w: 0.39999999999999997, h: 0.4 });
    expect(dragToArea(-0.2, 0.9, 0.3, 1.4)).toEqual({ x: 0, y: 0.9, w: 0.3, h: 0.09999999999999998 });
  });
  it("ignores a click or a sliver", () => {
    expect(dragToArea(0.5, 0.5, 0.5, 0.5)).toBeNull();
    expect(dragToArea(0.1, 0.1, 0.5, 0.11)).toBeNull();
  });
  it("maps to whole pixels inside the source", () => {
    expect(areaToPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, 1600, 900)).toEqual({ sx: 400, sy: 450, sw: 800, sh: 450 });
    const edge = areaToPixels({ x: 0.999, y: 0.999, w: 0.5, h: 0.5 }, 1000, 1000);
    expect(edge.sx + edge.sw).toBeLessThanOrEqual(1000);
    expect(edge.sw).toBeGreaterThanOrEqual(1);
  });
});
