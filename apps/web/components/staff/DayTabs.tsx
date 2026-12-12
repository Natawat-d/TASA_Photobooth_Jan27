"use client";

export function DayTabs({ days, value, onChange }: { days: { date: string; label: string; note: string }[]; value: string; onChange: (date: string) => void }) {
  return (
    <div role="tablist" aria-label="Booth days" className="flex gap-2 overflow-x-auto pb-1">
      {days.map((d) => {
        const active = d.date === value;
        return (
          <button
            key={d.date}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(d.date)}
            className={`shrink-0 rounded-xl border-2 px-4 py-2 text-left transition ${active ? "border-[var(--tasa-navy)] bg-[var(--tasa-navy)] text-white" : "border-[var(--tasa-cream-deep)] bg-white text-[var(--tasa-navy)] hover:border-[var(--tasa-navy)]/40"}`}
          >
            <span className="block text-sm font-bold">{d.label}</span>
            <span className={`text-[11px] ${active ? "text-[var(--tasa-gold)]" : "text-[var(--tasa-muted)]"}`}>{d.note}</span>
          </button>
        );
      })}
    </div>
  );
}
