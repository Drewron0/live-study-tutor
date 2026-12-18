import { afterEach, describe, expect, it, vi } from "vitest";
import { runTool, type ToolContext } from "./tools";
import type { Visual } from "./visuals";

function ctx() {
  const calls = { mode: [] as string[], added: [] as Visual[], updates: [] as [string, Partial<Visual>][], cleared: 0, confusions: [] as unknown[] };
  const c: ToolContext = {
    setMode: (m) => calls.mode.push(m),
    addConfusion: (x) => calls.confusions.push(x),
    addVisual: (v) => calls.added.push(v),
    updateVisual: (id, p) => calls.updates.push([id, p]),
    clearVisual: () => calls.cleared++,
  };
  return { c, calls };
}

afterEach(() => vi.unstubAllGlobals());

describe("runTool", () => {
  it("keeps a written question list in visual history with line breaks", () => {
    const { c, calls } = ctx();
    const body = "1. Apa prediksimu?\n2. Bagaimana cara mengujinya?";
    expect(runTool({ name: "show_text", args: { caption: "Latihan", body } }, c).ok).toBe(true);
    expect(calls.added).toMatchObject([{ kind: "text", caption: "Latihan", body, status: "ready" }]);
    expect(runTool({ name: "show_text", args: { body: " " } }, c).ok).toBe(false);
  });
  it("set_mode accepts known modes only", () => {
    const { c, calls } = ctx();
    expect(runTool({ name: "set_mode", args: { mode: "debat" } }, c)).toEqual({ ok: true, shown: "mode debat" });
    expect(runTool({ name: "set_mode", args: { mode: "santai" } }, c).ok).toBe(false);
    expect(calls.mode).toEqual(["debat"]);
  });

  it("show_image replies at once and fills the visual when images arrive", async () => {
    const images = [{ title: "t", url: "u", width: 1, height: 1, page: "p", author: "a", license: "l" }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ images }))));
    const { c, calls } = ctx();
    const reply = runTool({ name: "show_image", args: { query: "cell", caption: "Sel" } }, c);
    expect(reply).toEqual({ ok: true, shown: "Sel" });
    expect(calls.added[0]).toMatchObject({ kind: "image", status: "loading", caption: "Sel" });
    await vi.waitFor(() => expect(calls.updates[0]?.[1]).toMatchObject({ status: "ready", images }));
  });

  it("show_image marks the visual as failed when the search fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "busy" }), { status: 502 })));
    const { c, calls } = ctx();
    runTool({ name: "show_image", args: { query: "x", caption: "x" } }, c);
    await vi.waitFor(() => expect(calls.updates[0]?.[1]).toMatchObject({ status: "error", error: "busy" }));
  });

  it("rejects empty arguments and unknown tools", () => {
    const { c, calls } = ctx();
    expect(runTool({ name: "show_diagram", args: { description: " " } }, c).ok).toBe(false);
    expect(runTool({ name: "launch_rocket", args: {} }, c).ok).toBe(false);
    expect(calls.added).toHaveLength(0);
  });

  it("clear_visual clears the panel", () => {
    const { c, calls } = ctx();
    expect(runTool({ name: "clear_visual" }, c)).toEqual({ ok: true });
    expect(calls.cleared).toBe(1);
  });
});

describe("Fase 4 tools", () => {
  it("mark_confusion records silently and needs a topic", () => {
    const { c, calls } = ctx();
    expect(runTool({ name: "mark_confusion", args: { topic: "batch vs layer norm", note: "mixed up" } }, c)).toEqual({ ok: true });
    expect(calls.confusions).toMatchObject([{ topic: "batch vs layer norm", note: "mixed up" }]);
    expect(runTool({ name: "mark_confusion", args: {} }, c).ok).toBe(false);
  });

  it("show_animation adds a loading visual and fills it in", async () => {
    vi.stubGlobal("indexedDB", undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ html: "<!doctype html><svg></svg>" }), { status: 200 })),
    );
    const { c, calls } = ctx();
    const r = runTool({ name: "show_animation", args: { concept: "gradient descent", steps: ["a", "b"], caption: "GD" } }, c);
    expect(r.ok).toBe(true);
    expect(calls.added[0]).toMatchObject({ kind: "animation", status: "loading", steps: ["a", "b"] });
    await vi.waitFor(() => expect(calls.updates.at(-1)?.[1]).toMatchObject({ status: "ready" }));
  });
});
