import { useEffect, useRef, useState, type PointerEvent } from "react";
import { X } from "lucide-react";
import { dragToArea, type AreaFraction } from "../live/frame-diff";
import { IconButton } from "./IconButton";
import "./AreaPicker.css";

interface Props {
  stream: MediaStream;
  onPick: (area: AreaFraction) => void;
  onClose: () => void;
}

/** The shared screen, large: drag a box around the part you are asking about. */
export function AreaPicker({ stream, onPick, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [ratio, setRatio] = useState(16 / 10);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.srcObject = stream;
    const sync = () => v.videoWidth && setRatio(v.videoWidth / v.videoHeight);
    v.addEventListener("loadedmetadata", sync);
    v.addEventListener("resize", sync);
    return () => {
      v.removeEventListener("loadedmetadata", sync);
      v.removeEventListener("resize", sync);
    };
  }, [stream]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const area = drag && dragToArea(drag.x0, drag.y0, drag.x1, drag.y1);

  return (
    <div className="picker" role="dialog" aria-modal="true" aria-label="Tandai area layar" onClick={onClose}>
      <div className="picker__head" onClick={(e) => e.stopPropagation()}>
        <p className="picker__hint">Tarik kotak di bagian yang mau kamu tanyakan.</p>
        <IconButton label="Batal (Esc)" icon={<X size={18} />} onClick={onClose} />
      </div>
      <div
        className="picker__stage"
        style={{ aspectRatio: String(ratio) }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = point(e);
          setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const p = point(e);
          setDrag({ ...drag, x1: p.x, y1: p.y });
        }}
        onPointerUp={() => {
          setDrag(null);
          if (area) onPick(area);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        <video ref={video} className="picker__video" autoPlay muted playsInline />
        {area && (
          <div
            className="picker__box"
            style={{
              left: `${area.x * 100}%`,
              top: `${area.y * 100}%`,
              width: `${area.w * 100}%`,
              height: `${area.h * 100}%`,
            }}
          />
        )}
      </div>
    </div>
  );
}
