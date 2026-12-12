"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { defaultDay } from "@/lib/staffList";
import { todayBangkok } from "@/lib/time";
import { DayTabs } from "./DayTabs";
import { useStaff } from "./StaffData";

const LOOK = {
  confirmed: { box: "border-emerald-600 bg-emerald-50", tag: "text-emerald-700", label: "Confirmed" },
  submitted: { box: "border-[var(--tasa-red)] bg-red-50", tag: "text-[var(--tasa-red)]", label: "Slip to check" },
  held: { box: "border-[var(--tasa-gold)] bg-[var(--tasa-gold-soft)]/60", tag: "text-[var(--tasa-muted)]", label: "Held, unpaid" },
  free: { box: "border-[var(--tasa-cream-deep)] bg-white", tag: "text-[var(--tasa-muted)]", label: "Free" },
} as const;

/** Every slot on a day and who has it. */
export function Schedule() {
  const { data, now } = useStaff();
  const [picked, setPicked] = useState("");

  const days = useMemo(() => {
    const byDay = new Map<string, { label: string; taken: number; total: number }>();
    for (const s of data?.slots ?? []) {
      const d = byDay.get(s.date) ?? { label: s.day_label, taken: 0, total: 0 };
      d.total++;
      if (s.state !== "free") d.taken++;
      byDay.set(s.date, d);
    }
    return [...byDay.entries()].map(([date, d]) => ({ date, label: d.label, note: `${d.taken} of ${d.total} taken` }));
  }, [data]);

  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;
  if (days.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-10 text-center text-sm text-[var(--tasa-muted)]">
        There are no slots yet. Add rows to the Slots tab of the sheet (date, time, open).
      </div>
    );
  }

  const day = days.some((d) => d.date === picked) ? picked : defaultDay(days.map((d) => d.date), todayBangkok(now));
  const slots = data.slots.filter((s) => s.date === day);

  return (
    <>
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Schedule</h1>
      <div className="mt-3">
        <DayTabs days={days} value={day} onChange={setPicked} />
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--tasa-muted)]">
        {Object.values(LOOK).map((l) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <span className={`inline-block h-3 w-3 rounded border-2 ${l.box}`} /> {l.label}
          </li>
        ))}
      </ul>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {slots.map((s) => {
          const look = LOOK[s.state];
          const inner = (
            <>
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold tabular-nums text-[var(--tasa-navy)]">{s.time_label}</span>
                <span className={`text-[10px] font-bold uppercase tracking-wider ${look.tag}`}>{s.state === "free" && !s.open ? "Closed" : look.label}</span>
              </span>
              <span className="mt-0.5 block truncate text-sm">{s.customer_name || (s.state === "free" ? "—" : "(no name)")}</span>
            </>
          );
          const box = `block rounded-lg border-2 px-3 py-2 ${look.box} ${s.state === "free" && !s.open ? "opacity-50" : ""}`;
          return (
            <li key={s.time}>
              {s.customer_id ? (
                <Link href={`/staff?find=${encodeURIComponent(s.customer_id)}`} className={`${box} transition hover:shadow-md`}>
                  {inner}
                </Link>
              ) : (
                <div className={box}>{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
