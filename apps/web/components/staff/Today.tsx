"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DepositedBadge, Pill, StatusPill } from "@/components/ui";
import { baht } from "@/lib/labels";
import { dayList, defaultDay, isLate } from "@/lib/staffList";
import { todayBangkok } from "@/lib/time";
import type { StaffCustomer } from "@/lib/view";
import { DayTabs } from "./DayTabs";
import { ProgressButtons } from "./ProgressButtons";
import { useStaff } from "./StaffData";

function Row({ c, late }: { c: StaffCustomer; late: boolean }) {
  const dim = c.status === "done" || c.status === "no_show" || c.status === "cancelled";
  return (
    <li className={`rounded-2xl border-2 bg-white px-4 py-3 shadow-sm ${late ? "border-[var(--tasa-red)]" : "border-[var(--tasa-cream-deep)]"} ${dim ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="w-[5.25rem] shrink-0 whitespace-nowrap text-base font-bold tabular-nums text-[var(--tasa-navy)]">{c.booking?.time_label ?? "—"}</span>
          <div className="min-w-0">
            <Link href={`/staff?find=${encodeURIComponent(c.id)}`} className="block truncate font-semibold text-[var(--tasa-navy)] underline-offset-2 hover:underline">
              {c.name || "(no name)"}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <StatusPill status={c.status} />
              {c.booking?.status === "confirmed" && <DepositedBadge />}
              {late && <Pill tone="red">Late</Pill>}
              <span className="text-xs text-[var(--tasa-muted)]">
                {c.order_saved_at ? `Paid ${baht(c.balance_paid)} of ${baht(c.balance.due)}` : `To collect ${baht(c.balance.due)}`}
              </span>
            </div>
          </div>
        </div>
        <ProgressButtons customer={c} compact />
      </div>
    </li>
  );
}

/** The booth-day list: who is due, who is here, who is done. */
export function Today() {
  const { data, now } = useStaff();
  const [picked, setPicked] = useState("");

  const days = useMemo(() => {
    const labels = new Map<string, string>();
    for (const s of data?.slots ?? []) labels.set(s.date, s.day_label);
    return [...labels.entries()].map(([date, label]) => ({ date, label, note: `${dayList(data?.customers ?? [], date).length} booked` }));
  }, [data]);

  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;

  const today = todayBangkok(now);
  const day = days.some((d) => d.date === picked) ? picked : defaultDay(days.map((d) => d.date), today);
  const booked = dayList(data.customers, day);
  // People at the booth who have no slot on this day (walk-ins, or someone who came on another day).
  const extras = data.customers.filter((c) => (c.status === "arrived" || c.status === "shooting") && c.booking?.date !== day);
  const count = (statuses: string[]) => booked.filter((c) => statuses.includes(c.status)).length + extras.filter((c) => statuses.includes(c.status)).length;
  const tiles = [
    ["Still to come", booked.filter((c) => c.status === "confirmed").length],
    ["Waiting here", count(["arrived"])],
    ["Shooting", count(["shooting"])],
    ["Done", count(["done"])],
  ] as const;

  return (
    <>
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Booth day</h1>
      {days.length > 0 && (
        <div className="mt-3">
          <DayTabs days={days} value={day} onChange={setPicked} />
        </div>
      )}

      <ul className="mt-3 grid grid-cols-4 gap-2 text-center">
        {tiles.map(([label, n]) => (
          <li key={label} className="rounded-xl border-2 border-[var(--tasa-cream-deep)] bg-white px-2 py-2">
            <span className="block text-2xl font-bold tabular-nums text-[var(--tasa-navy)]">{n}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--tasa-muted)]">{label}</span>
          </li>
        ))}
      </ul>

      {extras.length > 0 && (
        <>
          <h2 className="mt-5 text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)]">At the booth without a slot today</h2>
          <ul className="mt-2 space-y-2">
            {extras.map((c) => (
              <Row key={c.id} c={c} late={false} />
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-5 text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)]">Booked slots</h2>
      {booked.length === 0 ? (
        <div className="mt-2 rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-10 text-center text-sm text-[var(--tasa-muted)]">
          Nobody is booked on this day yet.
        </div>
      ) : (
        <ul className="mt-2 space-y-2">
          {booked.map((c) => (
            <Row key={c.id} c={c} late={day === today && isLate(c, now, data.settings.late_minutes)} />
          ))}
        </ul>
      )}
    </>
  );
}
