import type { ReactNode } from "react";
import { STATUS_LABEL, type Tone } from "@/lib/labels";
import type { Status } from "@/lib/types";

export function BrandHeader({ children, wide = false }: { children?: ReactNode; wide?: boolean }) {
  return (
    <header className="border-b-4 border-[var(--tasa-gold)] bg-[var(--tasa-navy)] text-white shadow-md">
      <div className={`mx-auto flex ${wide ? "max-w-5xl" : "max-w-2xl"} items-center justify-between gap-3 px-4 py-3`}>
        <a href="/" className="flex items-baseline gap-2 leading-none">
          <span className="text-xl font-extrabold tracking-tight sm:text-2xl">TASA</span>
          <span className="text-3xl text-[var(--tasa-red-soft)] sm:text-4xl" style={{ fontFamily: "var(--font-script)" }}>
            Snap
          </span>
          <span className="hidden text-[10px] font-semibold uppercase tracking-[0.3em] text-white/70 sm:inline">Studio</span>
        </a>
        <div className="flex items-center gap-2">{children}</div>
      </div>
    </header>
  );
}

export function Shell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <main className={`mx-auto ${wide ? "max-w-5xl" : "max-w-2xl"} px-4 pb-16 pt-6`}>{children}</main>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border-2 border-[var(--tasa-cream-deep)] bg-white p-5 shadow-sm ${className}`}>{children}</section>
  );
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)] ${className}`}>{children}</p>
  );
}

/** Class names for buttons and links that look like buttons. */
/** Google's "G" mark in its own colours, for the sign-in button. Decorative: the button's text names it. */
export function GoogleLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className={className}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export const btn = {
  primary:
    "inline-flex items-center justify-center rounded-lg bg-[var(--tasa-red)] px-4 py-2.5 text-sm font-semibold uppercase tracking-wider text-white transition enabled:hover:bg-[var(--tasa-red-soft)] disabled:cursor-not-allowed disabled:opacity-50",
  navy: "inline-flex items-center justify-center rounded-lg bg-[var(--tasa-navy)] px-4 py-2.5 text-sm font-semibold uppercase tracking-wider text-white transition enabled:hover:bg-[var(--tasa-navy-soft)] disabled:cursor-not-allowed disabled:opacity-50",
  ghost:
    "inline-flex items-center justify-center rounded-lg border border-[var(--tasa-navy)]/25 bg-white px-4 py-2.5 text-sm font-medium text-[var(--tasa-navy)] transition enabled:hover:border-[var(--tasa-navy)] disabled:cursor-not-allowed disabled:opacity-50",
  small:
    "inline-flex items-center justify-center rounded border border-[var(--tasa-navy)]/20 bg-white px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--tasa-navy)] transition enabled:hover:border-[var(--tasa-navy)] enabled:hover:bg-[var(--tasa-navy)] enabled:hover:text-white disabled:opacity-50",
  header:
    "rounded-full bg-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/80 transition hover:bg-white/20",
};

export const inputClass =
  "w-full rounded-lg border-2 border-[var(--tasa-cream-deep)] bg-white px-3 py-2 text-[15px] text-[var(--tasa-ink)] outline-none transition placeholder:text-[var(--tasa-muted)]/60 focus:border-[var(--tasa-navy)]";

const NOTICE: Record<"info" | "warn" | "error" | "ok", string> = {
  info: "border-[var(--tasa-navy)] bg-white text-[var(--tasa-ink)]",
  warn: "border-[var(--tasa-red)] bg-[var(--tasa-gold-soft)]/60 text-[var(--tasa-ink)]",
  error: "border-[var(--tasa-red)] bg-red-50 text-[var(--tasa-red)]",
  ok: "border-emerald-600 bg-emerald-50 text-emerald-800",
};

export function Notice({ tone = "info", children, className = "" }: { tone?: keyof typeof NOTICE; children: ReactNode; className?: string }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-lg border-l-4 px-3 py-2 text-sm ${NOTICE[tone]} ${className}`}>
      {children}
    </div>
  );
}

const TONE: Record<Tone, string> = {
  muted: "bg-[var(--tasa-cream-deep)] text-[var(--tasa-muted)]",
  gold: "bg-[var(--tasa-gold)] text-[var(--tasa-navy)] ring-1 ring-[var(--tasa-navy)]/10",
  navy: "bg-[var(--tasa-navy)] text-white",
  red: "bg-[var(--tasa-red)] text-white",
  green: "bg-emerald-600 text-white",
};

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.15em] shadow-sm ${TONE[tone]}`}>
      {children}
    </span>
  );
}

export function StatusPill({ status }: { status: Status }) {
  const { label, tone } = STATUS_LABEL[status];
  return <Pill tone={tone}>{label}</Pill>;
}

export function EarlyBirdBadge() {
  return (
    <Pill tone="gold">
      <span aria-hidden>★</span> Early Bird
    </Pill>
  );
}

export function TimeslotBadge({ day, slot }: { day: string; slot: string }) {
  return (
    <Pill tone="navy">
      <span aria-hidden>◷</span> {day} · {slot}
    </Pill>
  );
}

/** Marks a booking for the outdoor session. A studio booking carries no mark: it is the usual case. */
export function OutdoorBadge({ product }: { product: string | undefined }) {
  if (product !== "outdoor") return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-700 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.15em] text-white shadow-sm">
      <span aria-hidden>☼</span> Outdoor
    </span>
  );
}

const SLIP_KINDS = {
  studio: { look: "bg-[var(--tasa-navy)]", icon: "📷", label: "Studio (indoor)" },
  outdoor: { look: "bg-sky-700", icon: "☼", label: "Outdoor" },
  bag: { look: "bg-amber-700", icon: "🧳", label: "Bag drop-off" },
} as const;

/** What a slip pays for, so staff never mix them up: the studio or outdoor session, or a bag drop-off. */
export function SlipKindBadge({ kind }: { kind: keyof typeof SLIP_KINDS }) {
  const k = SLIP_KINDS[kind];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.15em] text-white shadow-sm ${k.look}`}>
      <span aria-hidden>{k.icon}</span> {k.label}
    </span>
  );
}

export function DepositedBadge() {
  return (
    <Pill tone="green">
      <span aria-hidden>✓</span> Deposited
    </Pill>
  );
}

/** The navy panel that shows a time slot, as on last time's staff cards. */
export function SlotPanel({ eyebrow, time, right, children }: { eyebrow: ReactNode; time: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl bg-[var(--tasa-navy)] text-white shadow-sm">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.28em] text-[var(--tasa-gold)]">{eyebrow}</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">{time}</p>
        </div>
        {right ?? (
          <span className="text-3xl text-[var(--tasa-gold)]/80" aria-hidden>
            ◷
          </span>
        )}
      </div>
      {children && <div className="border-t border-white/15 bg-white/5 px-4 py-2 text-sm text-white/90">{children}</div>}
    </div>
  );
}
