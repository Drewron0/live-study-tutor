import type { FunctionCall } from "@google/genai";
import { fetchAnimation, fetchDiagram, fetchImages, type DiagramType, type Visual } from "./visuals";

export const MODES = ["tutor", "jelaskan", "kuis", "debat"] as const;
export type Mode = (typeof MODES)[number];
const DIAGRAM_TYPES: DiagramType[] = ["flowchart", "sequence", "mindmap", "class", "state"];

/** What a tool handler may change in the session. */
export interface Confusion {
  topic: string;
  note: string;
  at: number;
}

export interface ToolContext {
  setMode(mode: Mode): void;
  addConfusion(c: Confusion): void;
  addVisual(v: Visual): void;
  updateVisual(id: string, patch: Partial<Visual>): void;
  clearVisual(): void;
}

/** Short reply for the model (SPEC §7): { ok, shown } or { ok: false, reason }. */
export type ToolResult = { ok: true; shown?: string } | { ok: false; reason: string };

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v.trim() : fallback);
let counter = 0;
const newId = () => `v${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * Runs a tool call and returns the reply for the model right away. Visuals
 * load in the background: the tutor speaks only after it gets this reply, so
 * waiting for a 3-4 s diagram would delay the explanation.
 */
export function runTool(call: FunctionCall, ctx: ToolContext): ToolResult {
  const args = (call.args ?? {}) as Record<string, unknown>;
  try {
    switch (call.name) {
      case "set_mode": {
        const mode = str(args.mode) as Mode;
        if (!MODES.includes(mode)) return { ok: false, reason: `unknown mode "${mode}"` };
        ctx.setMode(mode);
        return { ok: true, shown: `mode ${mode}` };
      }
      case "show_text": {
        const body = str(args.body).slice(0, 12000);
        if (!body) return { ok: false, reason: "empty text" };
        const caption = str(args.caption) || "Catatan";
        ctx.addVisual({ id: newId(), kind: "text", caption, body, status: "ready" });
        return { ok: true, shown: caption };
      }
      case "show_image": {
        const query = str(args.query);
        if (!query) return { ok: false, reason: "query is empty" };
        const caption = str(args.caption, query);
        const id = newId();
        ctx.addVisual({ id, kind: "image", caption, query, status: "loading" });
        fetchImages(query).then(
          (images) => ctx.updateVisual(id, { images, status: "ready" }),
          (err) => ctx.updateVisual(id, { status: "error", error: message(err) }),
        );
        return { ok: true, shown: caption };
      }
      case "show_diagram": {
        const description = str(args.description);
        if (!description) return { ok: false, reason: "description is empty" };
        const type = DIAGRAM_TYPES.includes(args.type as DiagramType) ? (args.type as DiagramType) : "flowchart";
        const caption = str(args.caption, description.slice(0, 60));
        const id = newId();
        ctx.addVisual({ id, kind: "diagram", caption, description, diagramType: type, status: "loading" });
        fetchDiagram(description, type, caption).then(
          (code) => ctx.updateVisual(id, { code, status: "ready" }),
          (err) => ctx.updateVisual(id, { status: "error", error: message(err) }),
        );
        return { ok: true, shown: caption };
      }
      case "show_animation": {
        const concept = str(args.concept);
        if (!concept) return { ok: false, reason: "concept is empty" };
        const steps = Array.isArray(args.steps) ? args.steps.map((x) => str(x)).filter(Boolean).slice(0, 10) : [];
        const caption = str(args.caption, concept.slice(0, 60));
        const id = newId();
        ctx.addVisual({ id, kind: "animation", caption, concept, steps, status: "loading" });
        fetchAnimation(concept, steps, caption).then(
          (html) => ctx.updateVisual(id, { html, status: "ready" }),
          (err) => ctx.updateVisual(id, { status: "error", error: message(err) }),
        );
        return { ok: true, shown: `${caption} (animation loads in a few seconds)` };
      }
      case "mark_confusion": {
        const topic = str(args.topic);
        if (!topic) return { ok: false, reason: "topic is empty" };
        ctx.addConfusion({ topic, note: str(args.note), at: Date.now() });
        return { ok: true };
      }
      case "clear_visual":
        ctx.clearVisual();
        return { ok: true };
      default:
        return { ok: false, reason: `unknown tool ${call.name}` };
    }
  } catch (err) {
    return { ok: false, reason: message(err).slice(0, 200) };
  }
}

function message(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}
