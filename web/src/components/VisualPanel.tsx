import { memo, useEffect, useRef, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, X } from "lucide-react";
import { loadMermaid, type AnimationVisual, type DiagramVisual, type ImageVisual, type Visual } from "../live/visuals";
import { withCsp } from "../live/sandbox";
import { IconButton } from "./IconButton";
import "./VisualPanel.css";

interface Props {
  visuals: Visual[];
  index: number;
  onIndex: (i: number) => void;
}

/** Side panel: the visual the tutor is talking about, with its history. */
export function VisualPanel({ visuals, index, onIndex }: Props) {
  const v = visuals[index];
  if (!v) return null;
  return (
    <aside className="visual" aria-label="Panel visual">
      <header className="visual__head">
        <h2 className="visual__caption">{v.caption}</h2>
        {visuals.length > 1 && (
          <>
            <span className="visual__count">
              {index + 1}/{visuals.length}
            </span>
            <IconButton label="Sebelumnya" icon={<ChevronLeft size={18} />} disabled={index === 0} onClick={() => onIndex(index - 1)} />
            <IconButton
              label="Berikutnya"
              icon={<ChevronRight size={18} />}
              disabled={index === visuals.length - 1}
              onClick={() => onIndex(index + 1)}
            />
          </>
        )}
        <IconButton label="Tutup panel" icon={<X size={18} />} onClick={() => onIndex(-1)} />
      </header>

      <div className="visual__body">
        {v.status === "loading" && <div className="visual__loading" role="status" aria-label="Memuat visual" />}
        {v.status === "error" && (
          <p className="visual__error" role="alert">
            <AlertCircle size={14} aria-hidden />
            {ERROR_TEXT[v.kind]}
          </p>
        )}
        {v.status === "ready" && v.kind === "image" && <Images visual={v} />}
        {v.status === "ready" && v.kind === "diagram" && <Diagram visual={v} />}
        {v.status === "ready" && v.kind === "animation" && <Animation visual={v} />}
        {v.kind === "text" && <div className="material-text">{v.body}</div>}
      </div>
    </aside>
  );
}

const ERROR_TEXT: Record<Visual["kind"], string> = {
  text: "Teks gagal ditampilkan.",
  image: "Gambar tidak ditemukan.",
  diagram: "Diagram gagal dibuat.",
  animation: "Animasi gagal dibuat.",
};

/** Generated code runs here: scripts allowed, but an opaque origin and no network (CSP). */
const Animation = memo(function Animation({ visual }: { visual: AnimationVisual }) {
  return (
    <iframe
      className="visual__animation"
      title={visual.caption}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={withCsp(visual.html ?? "")}
    />
  );
});

function Images({ visual }: { visual: ImageVisual }) {
  const images = visual.images ?? [];
  const [pick, setPick] = useState(0);
  const img = images[Math.min(pick, images.length - 1)];
  if (!img) return null;
  return (
    <figure className="visual__figure">
      <img className="visual__image" src={img.url} alt={img.title} />
      {images.length > 1 && (
        <div className="visual__thumbs">
          {images.map((im, i) => (
            <button
              key={im.url}
              type="button"
              className="visual__thumb"
              aria-pressed={i === pick}
              aria-label={im.title}
              onClick={() => setPick(i)}
            >
              <img src={im.url} alt="" />
            </button>
          ))}
        </div>
      )}
      <figcaption className="visual__credit">
        <a href={img.page} target="_blank" rel="noreferrer noopener">
          {img.author}, {img.license}
        </a>
        , Wikimedia Commons
      </figcaption>
    </figure>
  );
}

let renderSeq = 0;

const Diagram = memo(function Diagram({ visual }: { visual: DiagramVisual }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const mermaid = await loadMermaid();
        const { svg } = await mermaid.render(`mmd-${++renderSeq}`, visual.code ?? "");
        if (!cancelled && ref.current) ref.current.innerHTML = svg; // sanitized: securityLevel "strict"
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visual.code]);

  if (failed) {
    return (
      <p className="visual__error" role="alert">
        <AlertCircle size={14} aria-hidden />
        Diagram gagal digambar.
      </p>
    );
  }
  return <div ref={ref} className="visual__diagram" role="img" aria-label={visual.caption} />;
});
