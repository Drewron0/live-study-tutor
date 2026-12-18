import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import { generateText, stripFence } from "../text-model.js";
import { searchCommonsImages } from "../wikimedia.js";

export const DIAGRAM_TYPES = ["flowchart", "sequence", "mindmap", "class", "state"] as const;
type DiagramType = (typeof DIAGRAM_TYPES)[number];

const diagramPrompt = fileURLToPath(new URL("../prompts/diagram.md", import.meta.url));
const animationPrompt = fileURLToPath(new URL("../prompts/animation.md", import.meta.url));

const MAX_ANIMATION_BYTES = 200_000;

/** The model's HTML, checked to be a single document; the client sandboxes it. */
export function cleanAnimation(raw: string): string {
  const html = stripFence(raw);
  const start = html.search(/<!doctype html|<html/i);
  if (start < 0) throw new Error("bukan dokumen HTML");
  // Cut at </html>: anything after it (a closing fence, a remark) is not the document.
  const end = html.search(/<\/html>/i);
  const doc = (end > start ? html.slice(start, end + "</html>".length) : html.slice(start)).trim();
  if (!/<svg|<canvas/i.test(doc)) throw new Error("tidak ada SVG atau canvas");
  if (doc.length > MAX_ANIMATION_BYTES) throw new Error("animasi terlalu besar");
  return doc;
}

export const visualRouter = Router();

/**
 * POST /api/diagram { description, type, caption?, previous?, error? } → { code, provider }
 * `previous` + `error` ask for a fix after the client failed to parse the code.
 */
visualRouter.post("/diagram", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const description = typeof body.description === "string" ? body.description.slice(0, 2000) : "";
  const type: DiagramType = DIAGRAM_TYPES.includes(body.type as DiagramType) ? (body.type as DiagramType) : "flowchart";
  if (!description.trim()) {
    res.status(400).json({ error: "description kosong" });
    return;
  }
  const caption = typeof body.caption === "string" ? body.caption.slice(0, 200) : "";
  let prompt = `Diagram type: ${type}\n${caption ? `Caption: ${caption}\n` : ""}Description: ${description}`;
  if (typeof body.previous === "string" && typeof body.error === "string") {
    prompt += `\n\nYour previous attempt failed to parse:\n${body.previous.slice(0, 4000)}\n\nParser error:\n${body.error.slice(0, 1000)}\n\nReturn a corrected diagram.`;
  }
  try {
    const result = await generateText({
      system: readFileSync(diagramPrompt, "utf8"),
      prompt,
      effort: "low",
      maxTokens: 4000,
    });
    res.json({ code: stripFence(result.text), provider: result.provider, model: result.model });
  } catch (err) {
    console.error("[diagram]", err);
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** POST /api/animation { concept, steps[], caption? } → { html, provider } */
visualRouter.post("/animation", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const concept = typeof body.concept === "string" ? body.concept.slice(0, 500) : "";
  const steps = Array.isArray(body.steps)
    ? body.steps.filter((x): x is string => typeof x === "string").slice(0, 10).map((x) => x.slice(0, 200))
    : [];
  const caption = typeof body.caption === "string" ? body.caption.slice(0, 200) : "";
  if (!concept.trim()) {
    res.status(400).json({ error: "concept kosong" });
    return;
  }
  const prompt = [
    `Concept: ${concept}`,
    caption && `Caption: ${caption}`,
    steps.length ? `Steps:\n${steps.map((x, i) => `${i + 1}. ${x}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    const system = readFileSync(animationPrompt, "utf8");
    let result = await generateText({ system, prompt, effort: "medium", timeoutMs: 30_000 });
    let html: string;
    try {
      html = cleanAnimation(result.text);
    } catch (err) {
      // One retry with the reason: models sometimes wrap the document in prose.
      result = await generateText({
        system,
        prompt: `${prompt}\n\nYour previous answer was rejected (${(err as Error).message}). Output only the HTML document.`,
        effort: "medium",
       
        timeoutMs: 30_000,
      });
      html = cleanAnimation(result.text);
    }
    res.json({ html, provider: result.provider, model: result.model });
  } catch (err) {
    console.error("[animation]", err);
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** GET /api/image?q= → { images: [...] } from Wikimedia Commons, with attribution. */
visualRouter.get("/image", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.slice(0, 200) : "";
  if (!q.trim()) {
    res.status(400).json({ error: "q kosong" });
    return;
  }
  try {
    res.json({ images: await searchCommonsImages(q, 3) });
  } catch (err) {
    console.error("[image]", err);
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
