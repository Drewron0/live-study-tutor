import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import { AudioLines, KeyRound } from "lucide-react";
import "./DesktopSetup.css";

export function DesktopSetup({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "setup" | "ready">("loading");
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/health").then(r => r.json()).then(h => setState(h.hasKey ? "ready" : "setup"))
      .catch(() => { setError("Server lokal belum siap. Buka ulang aplikasi."); setState("setup"); });
    const edit = () => setState("setup");
    window.addEventListener("edit-key", edit);
    return () => window.removeEventListener("edit-key", edit);
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/desktop/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.trim() }) });
      if (!res.ok) throw new Error((await res.json()).error);
      setKey(""); setState("ready");
    } catch (e) { setError(e instanceof Error ? e.message : "Coba lagi."); }
    finally { setBusy(false); }
  }
  if (state === "ready") return children;
  return <main className="desktop-setup"><AudioLines size={42} aria-hidden />
    <h1>{state === "loading" ? "Membuka Live Tutor..." : "Setup API Gemini"}</h1>
    {state === "setup" && <form onSubmit={save}>
      <p>Belum ada API key Gemini. Masukkan API key milikmu untuk suara dan materi. Kunci tersimpan di akun Windows ini.</p>
      <label>Gemini API key<input type="password" autoComplete="off" value={key} required onChange={e => setKey(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy || !key.trim()}>{busy ? "Memeriksa..." : "Periksa dan simpan"}</button>
      <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer"><KeyRound size={14}/> Buat API key di AI Studio</a>
    </form>}</main>;
}
