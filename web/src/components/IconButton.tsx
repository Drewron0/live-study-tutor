import type { ButtonHTMLAttributes, ReactNode } from "react";
import "./IconButton.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name; also shown as the tooltip. */
  label: string;
  icon: ReactNode;
  size?: "sm" | "lg";
  tone?: "default" | "voice" | "alert";
  pressed?: boolean;
}

export function IconButton({ label, icon, size = "sm", tone = "default", pressed, className = "", ...rest }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={`icon-btn icon-btn--${size} icon-btn--${tone} ${className}`}
      {...rest}
    >
      {icon}
    </button>
  );
}
