import { Mic, MicOff, NotebookText, PhoneOff, VolumeX } from "lucide-react";
import type { TutorState } from "../live/session";
import { IconButton } from "./IconButton";
import "./SessionControls.css";

interface Props {
  state: TutorState;
  active: boolean;
  onStart: () => void;
  onStop: () => void;
  onToggleMic: () => void;
  onSilence: () => void;
  pushToTalk: boolean;
  onTalk: (held: boolean) => void;
  /** Shown after a session with a conversation in it. */
  onRecap?: () => void;
}

export function SessionControls(p: Props) {
  const { state, active, onStart, onStop, onToggleMic, onSilence, pushToTalk, onTalk, onRecap } = p;
  if (!active) {
    return (
      <div className="controls controls--idle">
        <div className="controls__row">
          <button type="button" className="controls__start" onClick={onStart}>
            <Mic size={18} aria-hidden />
            Mulai
          </button>
          {onRecap && (
            <button type="button" className="controls__recap" onClick={onRecap}>
              <NotebookText size={18} aria-hidden />
              Rekap
            </button>
          )}
        </div>
        <p className="controls__hint">{onRecap ? "Sesi selesai. Lihat rekapnya atau lanjut belajar." : "Aku diam sampai kamu bertanya."}</p>
      </div>
    );
  }

  // Push-to-talk: the mic button is held, not toggled.
  const mic = pushToTalk ? (
    <IconButton
      size="lg"
      tone="voice"
      className={state.talking ? "is-talking" : ""}
      label="Tahan untuk bicara (Space)"
      pressed={state.talking}
      disabled={state.micMuted}
      icon={<Mic size={22} />}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onTalk(true);
      }}
      onPointerUp={() => onTalk(false)}
      onPointerCancel={() => onTalk(false)}
    />
  ) : (
    <IconButton
      size="lg"
      tone="voice"
      label={state.micMuted ? "Nyalakan mic (M)" : "Matikan mic (M)"}
      pressed={state.micMuted}
      icon={state.micMuted ? <MicOff size={22} /> : <Mic size={22} />}
      onClick={onToggleMic}
    />
  );

  return (
    <div className="controls">
      {mic}
      <IconButton
        size="lg"
        label="Hentikan jawaban (Esc)"
        icon={<VolumeX size={22} />}
        disabled={state.status !== "speaking"}
        onClick={onSilence}
      />
      <IconButton size="lg" tone="alert" label="Akhiri sesi" icon={<PhoneOff size={22} />} onClick={onStop} />
    </div>
  );
}
