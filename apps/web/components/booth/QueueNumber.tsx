import { formatQueueNo } from "@/lib/stations";

const SIZE = {
  sm: "h-7 min-w-7 px-1.5 text-xs",
  md: "h-10 min-w-10 px-2 text-lg",
  lg: "h-16 min-w-16 px-3 text-3xl",
} as const;

/** A queue number in its badge. With no number yet, `fallback` (a slot time, say) is shown plainly instead. */
export function QueueNumber({ no, size = "md", fallback }: { no: number | null; size?: keyof typeof SIZE; fallback?: string }) {
  if (no === null) {
    if (!fallback) return null;
    return <span className="inline-flex shrink-0 items-center whitespace-nowrap text-xs font-bold tabular-nums text-[var(--tasa-muted)]">{fallback}</span>;
  }
  return (
    <span
      aria-label={`Queue number ${no}`}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-[var(--tasa-navy)] font-bold tabular-nums leading-none text-[var(--tasa-gold)] ${SIZE[size]}`}
    >
      {formatQueueNo(no)}
    </span>
  );
}
