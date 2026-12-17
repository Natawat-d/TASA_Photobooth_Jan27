"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Notice } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { PRODUCTS, PRODUCT_SHORT, type Product } from "@/lib/products";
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
  const { data, now, refresh } = useStaff();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [wanted, setWanted] = useState<Product>("studio");

  // The products that have slots at all. With one there is nothing to switch between.
  const products = useMemo(() => PRODUCTS.filter((p) => (data?.slots ?? []).some((s) => s.product === p)), [data]);
  const product = products.includes(wanted) ? wanted : (products[0] ?? "studio");

  const days = useMemo(() => {
    const byDay = new Map<string, { label: string; taken: number; total: number }>();
    for (const s of data?.slots ?? []) {
      if (s.product !== product) continue;
      const d = byDay.get(s.date) ?? { label: s.day_label, taken: 0, total: 0 };
      d.total++;
      if (s.state !== "free") d.taken++;
      byDay.set(s.date, d);
    }
    return [...byDay.entries()].map(([date, d]) => ({ date, label: d.label, note: `${d.taken} of ${d.total} taken` }));
  }, [data, product]);

  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;
  if (days.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-10 text-center text-sm text-[var(--tasa-muted)]">
        There are no slots yet. Add rows to the Slots tab of the sheet (date, time, open, product).
      </div>
    );
  }

  const day = days.some((d) => d.date === picked) ? picked : defaultDay(days.map((d) => d.date), todayBangkok(now));
  const slots = data.slots.filter((s) => s.date === day && s.product === product);

  // Open or close one slot for students. A booking already in it stays.
  const toggle = async (time: string, open: boolean) => {
    setBusy(time);
    setError("");
    try {
      await api("/api/staff/slots", { method: "POST", body: { product, date: day, time, open } });
      await refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Schedule</h1>
      {products.length > 1 && (
        <div role="radiogroup" aria-label="Session" className="mt-3 inline-flex rounded-xl border-2 border-[var(--tasa-navy)]/20 bg-white p-1">
          {products.map((p) => {
            const mine = data.slots.filter((s) => s.product === p);
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={p === product}
                onClick={() => setWanted(p)}
                className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${p === product ? "bg-[var(--tasa-navy)] text-white" : "text-[var(--tasa-navy)] hover:bg-[var(--tasa-cream)]"}`}
              >
                {PRODUCT_SHORT[p]}
                <span className={`ml-2 text-xs font-semibold tabular-nums ${p === product ? "text-[var(--tasa-gold)]" : "text-[var(--tasa-muted)]"}`}>
                  {mine.filter((s) => s.state !== "free").length}/{mine.length}
                </span>
              </button>
            );
          })}
        </div>
      )}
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
      <p className="mt-2 text-xs text-[var(--tasa-muted)]">
        <strong>Close</strong> stops students booking a slot; <strong>Open</strong> lets them book it again. A booking already in it stays, and staff can still give a closed slot.
      </p>
      {error && (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      )}
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {slots.map((s) => {
          const look = LOOK[s.state];
          const inner = (
            <>
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold tabular-nums text-[var(--tasa-navy)]">{s.time_label}</span>
                <span className={`text-[10px] font-bold uppercase tracking-wider ${look.tag}`}>{s.state === "free" && !s.open ? "Closed" : !s.open ? `${look.label} · closed` : look.label}</span>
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
              {!s.past && (
                <button
                  type="button"
                  onClick={() => void toggle(s.time, !s.open)}
                  disabled={busy !== ""}
                  className={`mt-1 w-full rounded-md border px-2 py-0.5 text-xs font-semibold transition disabled:opacity-50 ${
                    s.open ? "border-[var(--tasa-cream-deep)] text-[var(--tasa-muted)] hover:bg-[var(--tasa-cream)]" : "border-emerald-600 text-emerald-700 hover:bg-emerald-50"
                  }`}
                >
                  {busy === s.time ? "Saving…" : s.open ? `Close ${s.time_label}` : `Open ${s.time_label}`}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
