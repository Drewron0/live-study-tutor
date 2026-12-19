import { useEffect, useRef } from "react";
import { KeyRound, Trash2, X } from "lucide-react";
import type { Settings } from "../live/session";
import { IconButton } from "./IconButton";
import "./SettingsSheet.css";

// Suggestions only: Kore and Zephyr are named in the current Live API docs,
// the rest are long-standing Gemini prebuilt voices. Any name can be typed.
const VOICES = ["Kore", "Zephyr", "Puck", "Charon", "Fenrir", "Aoede", "Leda", "Orus"];

interface Props {
  open: boolean;
  settings: Settings;
  sessionActive: boolean;
  canClear: boolean;
  onChange: (s: Settings) => void;
  onClearTranscript: () => void;
  onClose: () => void;
}

export function SettingsSheet({ open, settings, sessionActive, canClear, onChange, onClearTranscript, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current && !ref.current.contains(target) && !(target as HTMLElement).closest?.("[aria-haspopup]")) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, onClose]);

  return (
    <div
      ref={ref}
      className={`sheet${open ? " is-open" : ""}`}
      role="dialog"
      aria-label="Pengaturan"
      aria-hidden={!open}
      inert={!open}
      // Esc closes the sheet even while a field inside it has focus.
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="sheet__head">
        <h2 className="sheet__title">Pengaturan</h2>
        <IconButton label="Tutup" icon={<X size={18} />} onClick={onClose} />
      </div>

      <label className="sheet__field">
        <span className="sheet__label">Suara</span>
        <input
          className="sheet__input"
          list="voice-list"
          value={settings.voice}
          onChange={(e) => onChange({ ...settings, voice: e.target.value.trim() || "Kore" })}
        />
        <datalist id="voice-list">
          {VOICES.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </label>

      <label className="sheet__field">
        <span className="sheet__row">
          <span className="sheet__label">Jeda berpikir</span>
          <span className="sheet__caption">{(settings.silenceMs / 1000).toFixed(1)} dtk</span>
        </span>
        <input
          className="sheet__range"
          type="range"
          min={300}
          max={3000}
          step={100}
          value={settings.silenceMs}
          onChange={(e) => onChange({ ...settings, silenceMs: Number(e.target.value) })}
        />
        <span className="sheet__caption">Makin panjang, makin sabar AI menunggu kamu selesai bicara.</span>
      </label>

      <label className="sheet__field">
        <span className="sheet__row">
          <span className="sheet__label">Cek layar</span>
          <span className="sheet__caption">tiap {(settings.screenIntervalMs / 1000).toFixed(1)} dtk</span>
        </span>
        <input
          className="sheet__range"
          type="range"
          min={500}
          max={3000}
          step={250}
          value={settings.screenIntervalMs}
          onChange={(e) => onChange({ ...settings, screenIntervalMs: Number(e.target.value) })}
        />
        <span className="sheet__caption">Gambar hanya dikirim kalau layar berubah.</span>
      </label>

      <label className="sheet__switch">
        <span className="sheet__field">
          <span className="sheet__label">Tahan untuk bicara</span>
          <span className="sheet__caption">Tutor hanya mendengar saat Space ditahan.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={settings.pushToTalk}
          onChange={(e) => onChange({ ...settings, pushToTalk: e.target.checked })}
        />
      </label>

      {sessionActive && <p className="sheet__caption">Suara dan jeda berlaku di sesi berikutnya.</p>}

      {location.search === "?desktop" && !sessionActive && (
        <button type="button" className="sheet__key-btn" onClick={() => window.dispatchEvent(new Event("edit-key"))}>
          <KeyRound size={14} aria-hidden />
          Ganti API key
        </button>
      )}

      <div className="sheet__foot">
        <span className="sheet__caption">
          <kbd>Esc</kbd> hentikan, <kbd>M</kbd> mic, <kbd>A</kbd> tandai area{settings.pushToTalk && <>, <kbd>Space</kbd> bicara</>}
        </span>
        <IconButton label="Hapus transkrip" icon={<Trash2 size={16} />} disabled={!canClear} onClick={onClearTranscript} />
      </div>
    </div>
  );
}
