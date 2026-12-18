import { useEffect, useState } from "react";
import type { Settings } from "../live/session";

const KEY = "live-tutor.settings";
export const DEFAULT_SETTINGS: Settings = { voice: "Kore", silenceMs: 1200, screenIntervalMs: 1000, pushToTalk: false };

function load(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Settings persisted in localStorage. */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(settings)), [settings]);
  return [settings, setSettings] as const;
}
