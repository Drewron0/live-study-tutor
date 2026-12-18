import { useEffect, useRef } from "react";
import { Eye, EyeOff, MonitorOff, MonitorUp, SquareDashedMousePointer } from "lucide-react";
import type { ScreenState } from "../live/session";
import { IconButton } from "./IconButton";
import "./ScreenPreview.css";

interface Props {
  screen: ScreenState;
  stream: MediaStream | null;
  onShare: () => void;
  onPause: (paused: boolean) => void;
  onStop: () => void;
  /** Open the area picker; absent while the tutor cannot be told (not connected). */
  onMark?: () => void;
}

/**
 * What the tutor sees. A highlighted frame means frames are being sent;
 * paused dims it and nothing leaves the browser.
 */
export function ScreenPreview({ screen, stream, onShare, onPause, onStop, onMark }: Props) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  if (screen === "off" || !stream) {
    return (
      <div className="screen screen--off">
        <IconButton label="Tunjukkan layar ke tutor" icon={<MonitorUp size={18} />} onClick={onShare} />
      </div>
    );
  }

  const paused = screen === "paused";
  return (
    <div className={`screen${paused ? " is-paused" : ""}`}>
      <div className="screen__frame" role="img" aria-label={paused ? "Layar dijeda, tutor tidak melihat" : "Tutor melihat layar ini"}>
        <video ref={video} className="screen__video" autoPlay muted playsInline />
        {paused && <EyeOff className="screen__paused-icon" size={20} aria-hidden />}
        {!paused && <span className="screen__live" aria-hidden />}
      </div>
      <div className="screen__actions">
        <IconButton
          label="Tandai area (A)"
          icon={<SquareDashedMousePointer size={18} />}
          disabled={paused || !onMark}
          onClick={onMark}
        />
        <IconButton
          label={paused ? "Lanjutkan lihat layar" : "Jeda lihat layar"}
          icon={paused ? <Eye size={18} /> : <EyeOff size={18} />}
          onClick={() => onPause(!paused)}
        />
        <IconButton label="Berhenti bagikan layar" icon={<MonitorOff size={18} />} onClick={onStop} />
      </div>
    </div>
  );
}
