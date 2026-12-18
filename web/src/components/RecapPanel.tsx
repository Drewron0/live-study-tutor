import { useState } from "react";
import { AlertCircle, Download, Eye, RefreshCw, X } from "lucide-react";
import { downloadMarkdown, type Recap } from "../live/recap";
import type { RecapState } from "../hooks/useRecap";
import { IconButton } from "./IconButton";
import "./VisualPanel.css";
import "./RecapPanel.css";

interface Props {
  state: Exclude<RecapState, { status: "closed" }>;
  onRetry: () => void;
  onClose: () => void;
}

/** End-of-session recap in the side panel: what was covered, what confused you, self-test. */
export function RecapPanel({ state, onRetry, onClose }: Props) {
  return (
    <aside className="visual recap" aria-label="Rekap sesi">
      <header className="visual__head">
        <h2 className="visual__caption">Rekap</h2>
        {state.status === "ready" && (
          <IconButton label="Unduh .md" icon={<Download size={18} />} onClick={() => downloadMarkdown(state.recap)} />
        )}
        <IconButton
          label="Buat ulang"
          icon={<RefreshCw size={18} />}
          disabled={state.status === "loading"}
          onClick={onRetry}
        />
        <IconButton label="Tutup rekap" icon={<X size={18} />} onClick={onClose} />
      </header>

      <div className="visual__body recap__body">
        {state.status === "loading" && <div className="visual__loading" role="status" aria-label="Menyusun rekap" />}
        {state.status === "error" && (
          <p className="visual__error" role="alert">
            <AlertCircle size={14} aria-hidden />
            Rekap gagal dibuat. Coba buat ulang.
          </p>
        )}
        {state.status === "ready" && <RecapBody recap={state.recap} />}
      </div>
    </aside>
  );
}

function RecapBody({ recap }: { recap: Recap }) {
  return (
    <article className="recap__doc">
      <h1 className="recap__title">{recap.title}</h1>
      <p className="recap__text">{recap.summary}</p>

      {recap.confusions.length > 0 && (
        <section className="recap__section">
          <h3 className="recap__heading">Yang tadi membingungkan</h3>
          <ul className="recap__list">
            {recap.confusions.map((c) => (
              <li key={c.topic} className="recap__confusion">
                <span className="recap__topic">{c.topic}</span>
                <p className="recap__text">{c.explanation}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="recap__section">
        <h3 className="recap__heading">Uji diri</h3>
        <ol className="recap__list recap__questions">
          {recap.questions.map((q) => (
            <Question key={q.question} question={q.question} answer={q.answer} />
          ))}
        </ol>
      </section>
    </article>
  );
}

/** Answer stays hidden until asked for: try to recall first (retrieval practice). */
function Question({ question, answer }: { question: string; answer: string }) {
  const [shown, setShown] = useState(false);
  return (
    <li className="recap__question">
      <p className="recap__text">{question}</p>
      {shown ? (
        <p className="recap__answer">{answer}</p>
      ) : (
        <button type="button" className="recap__reveal" onClick={() => setShown(true)}>
          <Eye size={14} aria-hidden />
          Lihat jawaban
        </button>
      )}
    </li>
  );
}
