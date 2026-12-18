import { useEffect, useState } from "react";
import { VisualPanel } from "./VisualPanel";
import type { Visual } from "../live/visuals";

export function DesktopMaterial() {
  const [view, setView] = useState<{ visuals: Visual[]; index: number }>({ visuals: [], index: -1 });
  const [channel] = useState(() => new BroadcastChannel("desktop-material"));
  useEffect(() => {
    channel.onmessage = e => { if (e.data.type === "view") setView(e.data); };
    channel.postMessage({ type: "ready" });
    return () => { channel.onmessage = null; };
  }, [channel]);
  return <div className="material-window">{view.index < 0 ? <p className="material-empty">Materi dari tutor muncul di sini.</p> :
    <VisualPanel {...view} onIndex={index => channel.postMessage({ type: "index", index })} />}</div>;
}
