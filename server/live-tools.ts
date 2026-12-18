import { Behavior, Type, type FunctionDeclaration, type Tool } from "@google/genai";
import { MODES } from "./live-config.js";

/** Tools the Live model can call (SPEC §7). */
export const TOOL_NAMES = [
  "set_mode",
  "show_image",
  "show_diagram",
  "show_animation",
  "show_text",
  "clear_visual",
  "mark_confusion",
] as const;

/**
 * Non-blocking lets the tutor keep talking while a visual loads. On
 * gemini-live-1 that only works at MINIMAL thinking (the default); with any
 * other thinking level the tools stay blocking.
 */
export function liveTools(nonBlocking: boolean): Tool[] {
  const behavior = nonBlocking ? Behavior.NON_BLOCKING : undefined;
  const declarations: FunctionDeclaration[] = [
    {
      name: "show_text",
      description: "Display requested written content, notes or a numbered list of practice questions in the materials window.",
      parameters: { type: Type.OBJECT, properties: { caption: { type: Type.STRING }, body: { type: Type.STRING, description: "Plain text with line breaks, in the user's language." } }, required: ["caption", "body"] },
    },
    {
      name: "set_mode",
      description:
        "Switch the tutoring mode when the user asks for it (e.g. 'tes aku' → kuis, 'debat aku' → debat, 'jelasin aja semuanya' → jelaskan, 'balik normal' → tutor).",
      parameters: {
        type: Type.OBJECT,
        properties: { mode: { type: Type.STRING, enum: [...MODES] } },
        required: ["mode"],
      },
    },
    {
      name: "show_image",
      description:
        "Show 1-3 real images (photos, well-known existing diagrams, objects, places) in the side panel. Keep talking while it loads.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: "Short image search query in English, e.g. 'mitochondria structure'." },
          caption: { type: Type.STRING, description: "Very short caption, in the language of the user's last utterance." },
        },
        required: ["query", "caption"],
      },
    },
    {
      name: "show_diagram",
      description:
        "Draw a diagram in the side panel for a flow, sequence of steps, hierarchy, protocol exchange or relationship between concepts. Keep talking while it is drawn.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          description: {
            type: Type.STRING,
            description:
              "What the diagram must show: the nodes/participants and the steps or relations, in the language of the user's last utterance.",
          },
          type: { type: Type.STRING, enum: ["flowchart", "sequence", "mindmap", "class", "state"] },
          caption: { type: Type.STRING, description: "Very short caption, in the language of the user's last utterance." },
        },
        required: ["description", "type", "caption"],
      },
    },
    {
      name: "show_animation",
      description:
        "Play a short looping animation in the side panel, only for a process that changes over time and is much clearer in motion (e.g. gradient descent steps, a wave, sorting). Takes several seconds to appear; keep talking.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          concept: { type: Type.STRING, description: "The process to animate, in one sentence." },
          steps: { type: Type.ARRAY, items: { type: Type.STRING }, description: "2-6 steps of the process, in order." },
          caption: { type: Type.STRING, description: "Very short caption, in the language of the user's last utterance." },
        },
        required: ["concept", "steps", "caption"],
      },
    },
    {
      name: "mark_confusion",
      description:
        "Silently note something the user was confused about or got wrong, for the end-of-session recap. Call it whenever that happens; never mention it.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING, description: "The concept, a few words." },
          note: { type: Type.STRING, description: "What exactly was unclear or wrong, one sentence." },
        },
        required: ["topic", "note"],
      },
    },
    {
      name: "clear_visual",
      description: "Clear the side panel when the current visual no longer fits the conversation.",
    },
  ];
  return [{ functionDeclarations: declarations.map((d) => (behavior ? { ...d, behavior } : d)) }];
}
