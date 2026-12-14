"use client";

import { CHOICE_KINDS, KIND_LABEL } from "@/lib/choices";
import type { ChoiceView } from "@/lib/view";

/** The picture of a choice, or a plain tile with its first letter when it has none. */
export function ChoicePicture({ choice, className = "" }: { choice: ChoiceView; className?: string }) {
  if (choice.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={choice.image} alt="" loading="lazy" className={`bg-[var(--tasa-cream-deep)] object-cover ${className}`} />;
  }
  return (
    <span aria-hidden className={`flex items-center justify-center bg-[var(--tasa-cream-deep)] font-bold uppercase text-[var(--tasa-navy)]/50 ${className}`}>
      {choice.name.trim().slice(0, 1) || "?"}
    </span>
  );
}

/**
 * Props and poses as tiles to tick, as many as wanted up to `max`. Used by staff at the
 * props table and by customers on their own pass.
 */
export function ChoicePicker({
  choices,
  value,
  onChange,
  max,
  disabled = false,
}: {
  choices: ChoiceView[];
  value: string[];
  onChange: (next: string[]) => void;
  max: number;
  disabled?: boolean;
}) {
  const full = value.length >= max;
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div className="space-y-4">
      {CHOICE_KINDS.map((kind) => {
        const list = choices.filter((c) => c.kind === kind);
        if (list.length === 0) return null;
        const chosen = list.filter((c) => value.includes(c.id)).length;
        return (
          <fieldset key={kind}>
            <legend className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)]">
              {KIND_LABEL[kind].many}
              {chosen > 0 ? ` · ${chosen} chosen` : ""}
            </legend>
            <ul className="mt-2 grid grid-cols-3 gap-2 min-[480px]:grid-cols-4">
              {list.map((c) => {
                const on = value.includes(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={disabled || (!on && full)}
                      onClick={() => toggle(c.id)}
                      className={`relative block w-full overflow-hidden rounded-xl border-2 bg-white text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${on ? "border-[var(--tasa-red)] shadow-md" : "border-[var(--tasa-cream-deep)] enabled:hover:border-[var(--tasa-navy)]/40"}`}
                    >
                      <ChoicePicture choice={c} className="aspect-square w-full text-3xl" />
                      <span className={`block px-1.5 py-1 text-center text-xs font-semibold leading-tight ${on ? "bg-[var(--tasa-red)] text-white" : "text-[var(--tasa-navy)]"}`}>
                        {c.name}
                        {!c.active && <span className="block text-[10px] font-normal opacity-80">no longer offered</span>}
                      </span>
                      {on && (
                        <span aria-hidden className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--tasa-red)] text-sm font-bold text-white shadow">
                          ✓
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
    </div>
  );
}

/** What was chosen, as a short row of small pictures and names. */
export function PicksLine({ choices, picks, picked, className = "" }: { choices: ChoiceView[]; picks: string[]; picked: boolean; className?: string }) {
  const chosen = picks.map((id) => choices.find((c) => c.id === id)).filter((c): c is ChoiceView => Boolean(c));
  if (chosen.length === 0) {
    return picked ? <p className={`text-xs text-[var(--tasa-muted)] ${className}`}>No props, no special pose</p> : null;
  }
  return (
    <ul className={`flex flex-wrap gap-1 ${className}`} aria-label="Props and poses chosen">
      {chosen.map((c) => (
        <li key={c.id} className="inline-flex items-center gap-1 rounded-full border border-[var(--tasa-navy)]/15 bg-white py-0.5 pl-0.5 pr-2 text-[11px] font-semibold text-[var(--tasa-navy)]">
          <ChoicePicture choice={c} className="h-5 w-5 rounded-full text-[10px]" />
          {c.name}
        </li>
      ))}
    </ul>
  );
}
