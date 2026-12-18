import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  EndSensitivity,
  MediaResolution,
  Modality,
  StartSensitivity,
  type LiveConnectConfig,
  type ThinkingLevel,
} from "@google/genai";
import { TOOL_NAMES, liveTools } from "./live-tools.js";

export const MODES = ["tutor", "jelaskan", "kuis", "debat"] as const;
export type Mode = (typeof MODES)[number];

export interface SessionOptions {
  voice?: string;
  /** How long silence must last before the user's turn is considered over. */
  silenceMs?: number;
  mode?: Mode;
  /** Session resumption handle from a previous connection. */
  resumeHandle?: string;
}

const promptPath = fileURLToPath(new URL("./prompts/tutor.md", import.meta.url));

export function liveModel(): string {
  return process.env.GEMINI_LIVE_MODEL || "gemini-live-1";
}

const MODE_LABEL: Record<Mode, string> = {
  tutor: "Tutor",
  jelaskan: "Jelaskan",
  kuis: "Kuis",
  debat: "Debat",
};

export function systemInstruction(mode: Mode, toolsAvailable: string[]): string {
  // Read on every call so prompt edits apply without restarting the server.
  let text = readFileSync(promptPath, "utf8").trim();
  const toolNote = toolsAvailable.length
    ? `Tools available now: ${toolsAvailable.join(", ")}. Ignore instructions about any other tool.`
    : "No tools are available. Ignore instructions about calling tools; just change behaviour per mode.";
  text += `\n\nSESSION STATE:\n- Current mode: ${MODE_LABEL[mode]}.\n- ${toolNote}`;
  return text;
}

export function clampSilence(ms: unknown): number {
  const n = typeof ms === "number" && Number.isFinite(ms) ? ms : 1200;
  return Math.min(3000, Math.max(300, Math.round(n)));
}

/**
 * The single source of truth for the Live session config. The server locks it
 * into the ephemeral token, and the client connects with the same object, so
 * the system instruction is in effect whether or not the API honours the lock.
 */
export function buildLiveConfig(opts: SessionOptions): LiveConnectConfig {
  const mode: Mode = opts.mode && MODES.includes(opts.mode) ? opts.mode : "tutor";
  const thinking = process.env.GEMINI_THINKING_LEVEL as ThinkingLevel | undefined;
  // "auto" = send no languageCode and let the model follow the user.
  const langEnv = process.env.GEMINI_LANGUAGE_CODE || "auto";
  const languageCode = langEnv === "auto" ? undefined : langEnv;

  const config: LiveConnectConfig = {
    responseModalities: [Modality.AUDIO],
    systemInstruction: systemInstruction(mode, [...TOOL_NAMES]),
    tools: liveTools(!thinking || thinking.toUpperCase() === "MINIMAL"),
    speechConfig: {
      voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice || "Kore" } },
      ...(languageCode ? { languageCode } : {}),
    },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    realtimeInputConfig: {
      automaticActivityDetection: {
        disabled: false,
        startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
        // LOW = less eager to end the user's turn; people pause to think.
        endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
        prefixPaddingMs: 200,
        silenceDurationMs: clampSilence(opts.silenceMs),
      },
    },
    contextWindowCompression: { slidingWindow: {} },
    sessionResumption: opts.resumeHandle ? { handle: opts.resumeHandle } : {},
  };
  if (thinking) config.thinkingConfig = { thinkingLevel: thinking };
  // Screen frames: LOW/MEDIUM/HIGH trade tokens for legibility. Unset = API default.
  const res = process.env.GEMINI_MEDIA_RESOLUTION?.toUpperCase();
  if (res && ["LOW", "MEDIUM", "HIGH"].includes(res)) {
    config.mediaResolution = `MEDIA_RESOLUTION_${res}` as MediaResolution;
  }
  return config;
}
