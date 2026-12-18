import { PanelRight, ScrollText, SlidersHorizontal } from "lucide-react";
import type { Mode, Status } from "../live/session";
import { IconButton } from "./IconButton";
import { ModeMenu } from "./ModeMenu";
import "./TopBar.css";

const STATUS: Record<Status, string> = {
  idle: "Siap",
  connecting: "Menyambung",
  listening: "Mendengarkan",
  speaking: "Menjawab",
  reconnecting: "Menyambung ulang",
  error: "Terputus",
};

interface Props {
  status: Status;
  mode: Mode;
  transcriptOpen: boolean;
  settingsOpen: boolean;
  /** Visuals exist but the panel is closed: offer to reopen it. */
  hasMaterial: boolean;
  onShowVisual: () => void;
  onMode: (mode: Mode) => void;
  onToggleTranscript: () => void;
  onToggleSettings: () => void;
}

export function TopBar(p: Props) {
  return (
    <header className="topbar">
      <div className="topbar__status" role="status" aria-live="polite">
        <span className={`topbar__dot topbar__dot--${p.status}`} aria-hidden />
        {STATUS[p.status]}
      </div>
      <ModeMenu mode={p.mode} onChange={p.onMode} />
      <IconButton className={p.hasMaterial ? "material-ready" : ""} label={p.hasMaterial ? "Lihat materi dari tutor" : "Buka jendela materi"} icon={<PanelRight size={18} />} onClick={p.onShowVisual} />
      <IconButton
        label={p.transcriptOpen ? "Sembunyikan transkrip" : "Tampilkan transkrip"}
        icon={<ScrollText size={18} />}
        pressed={p.transcriptOpen}
        onClick={p.onToggleTranscript}
      />
      <IconButton
        label="Pengaturan"
        icon={<SlidersHorizontal size={18} />}
        pressed={p.settingsOpen}
        aria-haspopup="dialog"
        onClick={p.onToggleSettings}
      />
    </header>
  );
}
