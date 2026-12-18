/** Visuals the tutor puts in the side panel, and how they are fetched. */
import { cacheGet, cachePut } from "./cache";
import { animationKey } from "./sandbox";

export interface CommonsImage {
  title: string;
  url: string;
  width: number;
  height: number;
  page: string;
  author: string;
  license: string;
}

export type DiagramType = "flowchart" | "sequence" | "mindmap" | "class" | "state";

interface VisualBase {
  id: string;
  caption: string;
  status: "loading" | "ready" | "error";
  error?: string;
}
export interface ImageVisual extends VisualBase {
  kind: "image";
  query: string;
  images?: CommonsImage[];
}
export interface DiagramVisual extends VisualBase {
  kind: "diagram";
  description: string;
  diagramType: DiagramType;
  code?: string;
}
export interface AnimationVisual extends VisualBase {
  kind: "animation";
  concept: string;
  steps: string[];
  /** Self-contained HTML, shown in a sandboxed iframe. */
  html?: string;
}
export type Visual = ImageVisual | DiagramVisual | AnimationVisual | (VisualBase & { kind: "text"; body: string });

async function getJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

export async function fetchImages(query: string): Promise<CommonsImage[]> {
  const { images } = await getJson<{ images: CommonsImage[] }>(await fetch(`/api/image?q=${encodeURIComponent(query)}`));
  if (!images.length) throw new Error(`Tidak ada gambar untuk "${query}"`);
  return images;
}

/** Mermaid is large: load it only when the first diagram is needed. */
let mermaidReady: Promise<typeof import("mermaid").default> | null = null;
export function loadMermaid() {
  mermaidReady ??= import("mermaid").then(({ default: mermaid }) => {
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: v("--font"),
      themeVariables: {
        darkMode: true,
        background: v("--slate"),
        primaryColor: v("--slate"),
        primaryBorderColor: v("--marker"),
        primaryTextColor: v("--paper"),
        lineColor: v("--graphite"),
        textColor: v("--paper"),
        secondaryColor: v("--ink"),
        tertiaryColor: v("--ink"),
        noteBkgColor: v("--ink"),
        noteTextColor: v("--paper"),
        noteBorderColor: v("--line"),
        actorBkg: v("--slate"),
        actorBorder: v("--marker"),
        actorTextColor: v("--paper"),
        signalColor: v("--paper"),
        signalTextColor: v("--paper"),
      },
    });
    return mermaid;
  });
  return mermaidReady;
}

/** Diagram code from the text model, checked with mermaid.parse; one repair attempt. */
export async function fetchDiagram(description: string, type: DiagramType, caption = ""): Promise<string> {
  const ask = async (extra: Record<string, string> = {}) =>
    (
      await getJson<{ code: string }>(
        await fetch("/api/diagram", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description, type, caption, ...extra }),
        }),
      )
    ).code;
  const [mermaid, first] = await Promise.all([loadMermaid(), ask()]);
  try {
    await mermaid.parse(first);
    return first;
  } catch (err) {
    const fixed = await ask({ previous: first, error: err instanceof Error ? err.message : String(err) });
    await mermaid.parse(fixed); // still broken → the caller reports the error
    return fixed;
  }
}

/** Animation HTML, from the IndexedDB cache when this concept was animated before. */
export async function fetchAnimation(concept: string, steps: string[], caption = ""): Promise<string> {
  const key = animationKey(concept);
  const cached = await cacheGet(key);
  if (cached) return cached;
  const { html } = await getJson<{ html: string }>(
    await fetch("/api/animation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ concept, steps, caption }),
    }),
  );
  await cachePut(key, html);
  return html;
}
