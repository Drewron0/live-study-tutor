import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { MODES, type Mode } from "../live/tools";
import "./ModeMenu.css";

const LABEL: Record<Mode, { name: string; hint: string }> = {
  tutor: { name: "Tutor", hint: "Petunjuk dulu, kamu yang berpikir" },
  jelaskan: { name: "Jelaskan", hint: "Langsung dijelaskan lengkap" },
  kuis: { name: "Kuis", hint: "Tutor yang bertanya" },
  debat: { name: "Debat", hint: "Argumenmu ditantang" },
};

interface Props {
  mode: Mode;
  onChange: (mode: Mode) => void;
}

/** The mode pill; opens a short list. Voice ("debat aku") changes it too. */
export function ModeMenu({ mode, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div
      ref={ref}
      className="mode"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="mode__pill"
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Ganti mode"
        onClick={() => setOpen((v) => !v)}
      >
        {LABEL[mode].name}
        <ChevronRight size={15} className="mode__chevron" aria-hidden />
      </button>
      {open && (
        <ul className="mode__list" role="listbox" aria-label="Mode">
          {MODES.map((m) => (
            <li key={m}>
              <button
                type="button"
                role="option"
                aria-selected={m === mode}
                className="mode__option"
                onClick={() => {
                  onChange(m);
                  setOpen(false);
                }}
              >
                <span className="mode__text">
                  <span className="mode__name">{LABEL[m].name}</span>
                  <span className="mode__hint">{LABEL[m].hint}</span>
                </span>
                {m === mode && <Check size={16} aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
