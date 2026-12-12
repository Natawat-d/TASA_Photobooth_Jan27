const STEPS = ["Register", "Pick a slot", "Pay deposit", "Confirmed"];

/** Where the student is in the four steps. `current` is 1 to 4; 5 means all done. */
export function Steps({ current }: { current: number }) {
  return (
    <ol className="mb-5 grid grid-cols-4 gap-1.5" aria-label="Booking steps">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} aria-current={active ? "step" : undefined}>
            <div className={`h-1.5 rounded-full ${done ? "bg-[var(--tasa-navy)]" : active ? "bg-[var(--tasa-red)]" : "bg-[var(--tasa-cream-deep)]"}`} />
            <p className={`mt-1.5 text-[10px] font-bold uppercase tracking-[0.12em] ${active ? "text-[var(--tasa-red)]" : done ? "text-[var(--tasa-navy)]" : "text-[var(--tasa-muted)]/70"}`}>
              {done ? "✓ " : ""}
              {label}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
