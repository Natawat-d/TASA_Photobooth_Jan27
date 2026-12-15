"use client";

import { useMemo, useState } from "react";
import { Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { PRODUCTS, PRODUCT_NAME, sessionChangeNote, sessionMoveNote, sessionProduct, staffSessionChoice, type Product } from "@/lib/products";
import { todayBangkok } from "@/lib/time";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

/** Put a customer into a free slot, move them, or cancel their booking. */
export function SlotAssign({ customer: c, onClose }: { customer: StaffCustomer; onClose: () => void }) {
  const { data, now, refresh } = useStaff();
  const today = todayBangkok(now);
  const allFree = useMemo(() => (data?.slots ?? []).filter((s) => s.state === "free" && s.date >= today), [data, today]);
  // The box stays on the session the customer has (or the one staff chose), even when that
  // session is full: it never moves someone to the other session by itself.
  const withFree = useMemo(() => PRODUCTS.filter((p) => allFree.some((s) => s.product === p)), [allFree]);
  const [wanted, setWanted] = useState<Product>(sessionProduct(c, c.booking));
  const { product, options, full } = staffSessionChoice(wanted, withFree, c.booking?.product);
  const free = useMemo(() => allFree.filter((s) => s.product === product), [allFree, product]);
  const days = useMemo(() => [...new Map(free.map((s) => [s.date, s.day_label])).entries()], [free]);
  const [date, setDate] = useState(c.booking?.date && days.some(([d]) => d === c.booking?.date) ? c.booking.date : (days[0]?.[0] ?? ""));
  const day = days.some(([d]) => d === date) ? date : (days[0]?.[0] ?? "");
  const times = free.filter((s) => s.date === day);
  const [time, setTime] = useState("");
  const [paid, setPaid] = useState(Boolean(c.booking?.deposit_paid));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const chosen = times.some((s) => s.time === time) ? time : "";
  // A deposit that is paid (or on a slip waiting to be checked) was paid for the session they have now.
  const depositIn = c.booking && (c.booking.deposit_paid || c.booking.status === "submitted");
  const moveNote = data && c.booking && depositIn ? sessionMoveNote(data.settings, c.booking.product, product) : "";
  const changeNote = data && c.booking ? sessionChangeNote(data.settings, c.booking.product, product) : "";

  const run = async (kind: "reserve" | "cancel") => {
    setBusy(kind);
    setError("");
    try {
      if (kind === "reserve") {
        await api("/api/staff/reserve", { method: "POST", body: { customer_id: c.id, product, date: day, time: chosen, confirm: paid } });
      } else {
        await api(`/api/staff/claims/${encodeURIComponent(c.booking!.claim_id)}`, { method: "POST", body: { action: "cancel" } });
      }
      await refresh(true);
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setBusy("");
      void refresh(true);
    }
  };

  return (
    <div className="mt-3 rounded-xl border-2 border-[var(--tasa-navy)]/20 bg-white p-3">
      {allFree.length === 0 ? (
        <Notice tone="warn">There are no free slots left.</Notice>
      ) : (
        <>
          {(options.length > 1 || product !== "studio") && (
            <div className="mb-3">
              <label htmlFor={`${c.id}-product`} className="text-sm font-semibold text-[var(--tasa-navy)]">
                Session
              </label>
              <select
                id={`${c.id}-product`}
                value={product}
                onChange={(e) => {
                  setWanted(e.target.value as Product);
                  setTime("");
                }}
                className={`${inputClass} mt-1`}
              >
                {options.map((p) => (
                  <option key={p} value={p}>
                    {PRODUCT_NAME[p]}
                  </option>
                ))}
              </select>
            </div>
          )}
          {full && (
            <Notice tone="warn">
              There are no free {PRODUCT_NAME[product].toLowerCase()} slots left.
              {options.length > 1 ? " To move them to the other session, choose it under Session." : ""}
            </Notice>
          )}
          {!full && changeNote && (
            <Notice tone="warn" className="mb-3">
              {changeNote}
            </Notice>
          )}
          {!full && moveNote && (
            <Notice tone="warn" className="mb-3">
              {moveNote}
            </Notice>
          )}
          <div className={full ? "hidden" : "grid gap-3 sm:grid-cols-2"}>
            <div>
              <label htmlFor={`${c.id}-day`} className="text-sm font-semibold text-[var(--tasa-navy)]">
                Day
              </label>
              <select id={`${c.id}-day`} value={day} onChange={(e) => setDate(e.target.value)} className={`${inputClass} mt-1`}>
                {days.map(([d, label]) => (
                  <option key={d} value={d}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${c.id}-time`} className="text-sm font-semibold text-[var(--tasa-navy)]">
                Free time
              </label>
              <select id={`${c.id}-time`} value={chosen} onChange={(e) => setTime(e.target.value)} className={`${inputClass} mt-1`}>
                <option value="">Choose…</option>
                {times.map((s) => (
                  <option key={s.time} value={s.time}>
                    {s.time_label}
                    {s.open ? "" : " (closed to students)"}
                    {s.past ? " (already started)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className={full ? "hidden" : "mt-3 flex items-start gap-3 text-sm"}>
            <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--tasa-navy)]" />
            <span>
              The deposit is already paid.
              <span className="block text-xs text-[var(--tasa-muted)]">
                Either way the slot is theirs at once. Unticked, it is booked with no deposit, like a walk-in: they pay everything at the booth, with no Early Bird.
              </span>
            </span>
          </label>
        </>
      )}

      {error && (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void run("reserve")} disabled={Boolean(busy) || !chosen} className={`${btn.navy} flex-1`}>
          {busy === "reserve" ? "Saving…" : c.booking ? "Move to this slot" : "Put in this slot"}
        </button>
        <button type="button" onClick={onClose} disabled={Boolean(busy)} className={btn.ghost}>
          Close
        </button>
      </div>

      {c.booking && (
        <div className="mt-3 border-t border-[var(--tasa-cream-deep)] pt-3">
          {asking ? (
            <Notice tone="warn">
              <p>
                Cancel the booking for {c.booking.day_label} · {c.booking.time_label}
                {c.booking.product_note ? ` (${c.booking.product_note.toLowerCase()})` : ""}? The slot becomes free for others.
                {c.booking.deposit_paid ? " The deposit is not refunded by this." : ""}
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void run("cancel")} disabled={Boolean(busy)} className={`${btn.primary} flex-1`}>
                  {busy === "cancel" ? "Cancelling…" : "Yes, cancel booking"}
                </button>
                <button type="button" onClick={() => setAsking(false)} disabled={Boolean(busy)} className={btn.ghost}>
                  Keep it
                </button>
              </div>
            </Notice>
          ) : (
            <button type="button" onClick={() => setAsking(true)} className="text-sm font-semibold text-[var(--tasa-red)] underline">
              Cancel this booking
            </button>
          )}
        </div>
      )}
    </div>
  );
}
