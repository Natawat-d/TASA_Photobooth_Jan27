import type { ReactNode } from "react";

export const PROGRAMS = ["Master's degree", "Ph.D.", "Other"];

export function Label({ htmlFor, children, hint }: { htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="block">
      <span className="text-sm font-semibold text-[var(--tasa-navy)]">{children}</span>
      {hint && <span className="mt-0.5 block text-xs text-[var(--tasa-muted)]">{hint}</span>}
    </label>
  );
}

export function Stepper({ id, value, onChange, max = 20 }: { id: string; value: number; onChange: (n: number) => void; max?: number }) {
  const round = "flex h-9 w-9 items-center justify-center rounded-full border-2 border-[var(--tasa-navy)]/25 bg-white text-lg font-bold text-[var(--tasa-navy)] transition enabled:hover:border-[var(--tasa-navy)] disabled:opacity-30";
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="One fewer" disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))} className={round}>
        −
      </button>
      <output id={id} aria-live="polite" className="w-8 text-center text-xl font-bold tabular-nums text-[var(--tasa-red)]">
        {value}
      </output>
      <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className={round}>
        +
      </button>
    </div>
  );
}
