import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMaterialWindow } from "./hooks/useMaterialWindow";
import { AlertCircle, AudioLines, KeyRound } from "lucide-react";
import { useSettings } from "./hooks/useSettings";
import { useTutorSession } from "./hooks/useTutorSession";
import { useShortcuts } from "./hooks/useShortcuts";
import { usePushToTalk } from "./hooks/usePushToTalk";
import { useRecap } from "./hooks/useRecap";
import { canRecap } from "./live/recap";
import { RecapPanel } from "./components/RecapPanel";
import { AreaPicker } from "./components/AreaPicker";
import { TopBar } from "./components/TopBar";
import { VoiceStroke } from "./components/VoiceStroke";
import { SessionControls } from "./components/SessionControls";
import { ScreenPreview } from "./components/ScreenPreview";
import { VisualPanel } from "./components/VisualPanel";
import { Transcript } from "./components/Transcript";
import { SettingsSheet } from "./components/SettingsSheet";
import "./App.css";

export function App() {
  const [settings, setSettings] = useSettings();
  const { session, state, active } = useTutorSession(settings);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const material = useMaterialWindow();
  const native = (window as Window & { chrome?: { webview?: { postMessage(message: string): void } } }).chrome?.webview;
  const openMaterial = useCallback(() => native ? native.postMessage("material") : material.open(), [native, material.open]);
  useEffect(() => {
    if (!native) return;
    const channel = new BroadcastChannel("desktop-material");
    const publish = () => channel.postMessage({ type: "view", visuals: state.visuals, index: state.visualIndex });
    channel.onmessage = e => {
      if (e.data.type === "ready") publish();
      if (e.data.type === "index") {
        session.showVisual(e.data.index);
        if (e.data.index < 0) native.postMessage("close-material");
      }
    };
    publish();
    return () => channel.close();
  }, [native, session, state.visuals, state.visualIndex]);
  const latestMaterial = state.visuals.at(-1)?.id;
  const announced = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (latestMaterial && latestMaterial !== announced.current) openMaterial();
    announced.current = latestMaterial;
  }, [latestMaterial, openMaterial]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const closePicker = useCallback(() => setPicking(false), []);
  const screenStream = session.screenStream();
  const canMark = active && state.screen === "on" && !!screenStream;
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const getLevels = useCallback(() => session.levels(), [session]);

  useShortcuts({
    Escape: () => (settingsOpen ? closeSettings() : session.stopSpeaking()),
    m: () => session.setMicMuted(!session.state.micMuted),
    a: () => canMark && setPicking(true),
  });
  usePushToTalk(active && settings.pushToTalk, (held) => session.setTalking(held));

  const [missingKey, setMissingKey] = useState(false);
  useEffect(() => {
    if (location.search === "?desktop") return;
    fetch("/api/health").then((r) => r.json()).then((h) => {
      if (h && h.hasKey === false) setMissingKey(true);
    }).catch(() => {});
  }, []);
  const recap = useRecap(state.transcript, state.confusions);
  const recapOpen = recap.state.status !== "closed";
  // One side panel at a time: the recap replaces the visuals until closed.
  const panel = state.visualIndex >= 0 ? <VisualPanel visuals={state.visuals} index={state.visualIndex}
    onIndex={(i) => { session.showVisual(i); if (i < 0) material.close(); }} /> :
    <p className="material-empty">Animasi, diagram, dan teks dari tutor akan muncul di sini.</p>;
  const startSession = () => {
    recap.close();
    void session.start();
  };

  if (missingKey) {
    return (
      <main className="desktop-setup">
        <AudioLines size={42} aria-hidden />
        <h1>Setup API Gemini</h1>
        <p>Belum ada API key Gemini. Isi GEMINI_API_KEY di file .env lalu restart server untuk mulai.</p>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
          <KeyRound size={14} /> Buat API key di AI Studio
        </a>
      </main>
    );
  }

  return (
    <div className={`layout${recapOpen ? " has-visual" : ""}`}>
      <div className="app">
        <TopBar
          status={state.status}
          mode={state.mode}
          hasMaterial={state.visualIndex >= 0 && !material.host}
          onShowVisual={() => {
            if (state.visualIndex < 0 && state.visuals.length) session.showVisual(state.visuals.length - 1);
            openMaterial();
          }}
          onMode={(m) => session.setMode(m)}
          transcriptOpen={transcriptOpen}
          settingsOpen={settingsOpen}
          onToggleTranscript={() => setTranscriptOpen((v) => !v)}
          onToggleSettings={() => setSettingsOpen((v) => !v)}
        />
        <SettingsSheet
          open={settingsOpen}
          settings={settings}
          sessionActive={active}
          canClear={state.transcript.length > 0}
          onChange={setSettings}
          onClearTranscript={() => session.clearTranscript()}
          onClose={closeSettings}
        />

        <main className={`app__stage${transcriptOpen && state.transcript.length ? " has-transcript" : ""}`}>
          {active && (
            <ScreenPreview
              screen={state.screen}
              stream={screenStream}
              onShare={() => void session.shareScreen().catch((e) => console.error("[screen]", e))}
              onPause={(p) => session.setScreenPaused(p)}
              onStop={() => session.stopScreen()}
              onMark={canMark ? () => setPicking(true) : undefined}
            />
          )}
          <VoiceStroke status={state.status} getLevels={getLevels} />
          <SessionControls
            state={state}
            active={active}
            onStart={startSession}
            onRecap={!active && canRecap(state.transcript) ? () => recap.open() : undefined}
            onStop={() => session.stop()}
            onToggleMic={() => session.setMicMuted(!state.micMuted)}
            onSilence={() => session.stopSpeaking()}
            pushToTalk={settings.pushToTalk}
            onTalk={(held) => session.setTalking(held)}
          />
          {state.error && (
            <p className="app__error" role="alert">
              <AlertCircle size={14} aria-hidden />
              {state.error}
            </p>
          )}
        </main>

        {transcriptOpen && state.transcript.length > 0 && <Transcript entries={state.transcript} />}
        {picking && canMark && (
          <AreaPicker
            stream={screenStream}
            onClose={closePicker}
            onPick={(area) => {
              setPicking(false);
              session.markArea(area);
            }}
          />
        )}
      </div>
      {recap.state.status !== "closed" && (
        <RecapPanel state={recap.state} onRetry={recap.retry} onClose={recap.close} />
      )}
      {material.host && createPortal(panel, material.host)}
      {material.inline && <section className="material-fallback">
        <button onClick={material.close}>Kembali ke tutor</button>{panel}
      </section>}
    </div>
  );
}
