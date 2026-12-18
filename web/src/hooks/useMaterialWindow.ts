import { useCallback, useEffect, useRef, useState } from "react";

/** Open from a click so browsers allow the popup. React renders into its body. */
export function useMaterialWindow() {
  const popup = useRef<Window | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [inline, setInline] = useState(false);

  const open = useCallback(() => {
    if (popup.current && !popup.current.closed) {
      popup.current.focus();
      return;
    }
    const win = window.open("", "_blank", "popup,width=680,height=560");
    if (!win) {
      setInline(true);
      return;
    }
    popup.current = win;
    win.document.title = "Materi · Live Tutor";
    document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach(node =>
      win.document.head.appendChild(node.cloneNode(true))
    );
    win.document.documentElement.lang = "id";
    win.document.body.className = "material-window";
    win.addEventListener("pagehide", () => {
      popup.current = null;
      setHost(null);
    }, { once: true });
    setInline(false);
    setHost(win.document.body);
  }, []);

  useEffect(() => {
    const close = () => popup.current?.close();
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
    };
  }, []);
  return { open, host, inline, close: () => { popup.current?.close(); setInline(false); } };
}
