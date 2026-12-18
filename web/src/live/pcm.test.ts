import { describe, expect, it } from "vitest";
import { base64ToInt16, floatTo16BitPCM, int16ToBase64, pcm16ToFloat, resample, rms } from "./pcm";

describe("floatTo16BitPCM", () => {
  it("maps the full range and clamps out-of-range samples", () => {
    const out = floatTo16BitPCM(new Float32Array([0, 1, -1, 0.5, 2, -3]));
    expect(Array.from(out)).toEqual([0, 32767, -32768, 16384, 32767, -32768]);
  });
});

describe("pcm16ToFloat", () => {
  it("round-trips within one quantisation step", () => {
    const src = new Float32Array([0, 0.25, -0.25, 0.9, -0.9]);
    const back = pcm16ToFloat(floatTo16BitPCM(src));
    back.forEach((v, i) => expect(v).toBeCloseTo(src[i], 3));
  });
});

describe("resample", () => {
  it("48k → 16k keeps duration and a DC level", () => {
    const input = new Float32Array(4800).fill(0.5);
    const out = resample(input, 48000, 16000);
    expect(out.length).toBe(1600);
    expect(out.every((v) => Math.abs(v - 0.5) < 1e-6)).toBe(true);
  });

  it("44.1k → 16k produces the right length", () => {
    expect(resample(new Float32Array(44100), 44100, 16000).length).toBe(16000);
  });

  it("averages when downsampling (attenuates Nyquist-rate alternation)", () => {
    const alt = new Float32Array(300).map((_, i) => (i % 2 ? 1 : -1));
    const out = resample(alt, 48000, 16000);
    expect(rms(out)).toBeLessThan(0.5);
  });

  it("interpolates linearly when upsampling", () => {
    const out = resample(new Float32Array([0, 1]), 1, 2);
    expect(Array.from(out)).toEqual([0, 0.5, 1, 1].slice(0, out.length));
  });

  it("returns a copy at equal rates", () => {
    const input = new Float32Array([1, 2, 3]);
    const out = resample(input, 16000, 16000);
    expect(out).not.toBe(input);
    expect(Array.from(out)).toEqual([1, 2, 3]);
  });
});

describe("base64 PCM", () => {
  it("round-trips Int16 samples", () => {
    const pcm = new Int16Array([0, 1, -1, 32767, -32768, 1234]);
    expect(Array.from(base64ToInt16(int16ToBase64(pcm)))).toEqual(Array.from(pcm));
  });

  it("encodes little-endian bytes", () => {
    // 0x0102 → bytes 02 01 → "AgE="
    expect(int16ToBase64(new Int16Array([0x0102]))).toBe("AgE=");
  });

  it("handles large buffers without stack overflow", () => {
    const pcm = new Int16Array(200_000).map((_, i) => i % 1000);
    expect(base64ToInt16(int16ToBase64(pcm)).length).toBe(200_000);
  });

  it("encodes a subarray view, not the whole backing buffer", () => {
    const whole = new Int16Array([1, 2, 3, 4]);
    expect(Array.from(base64ToInt16(int16ToBase64(whole.subarray(2))))).toEqual([3, 4]);
  });
});

describe("rms", () => {
  it("is 0 for silence and empty input, 1 for full-scale square", () => {
    expect(rms(new Float32Array(10))).toBe(0);
    expect(rms(new Float32Array(0))).toBe(0);
    expect(rms(new Float32Array([1, -1, 1, -1]))).toBe(1);
  });
});
