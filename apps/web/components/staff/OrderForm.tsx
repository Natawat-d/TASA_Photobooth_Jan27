"use client";

import { useState } from "react";
import { Stepper } from "@/components/form";
import { Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { computeBalance } from "@/lib/pricing";
import { pricesFor, sessionProduct } from "@/lib/products";
import type { Settings } from "@/lib/types";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

const ROWS = [
  ["all_prints", "All prints", "Every printed photo they take home"],
  ["free_prints", "Free prints", "How many of those are free: 1 each, 2 for an Early Bird"],
  ["luxury_frames", "Luxury frames", ""],
  ["minimal_frames", "Minimal frames", ""],
  ["extra_time", "Extra time", "Units of extra shooting time"],
  ["external_print", "External prints", "Prints of photos not taken at the booth"],
] as const;

/** What the customer bought at the booth and what they paid. */
export function OrderForm({ customer: c, settings, onClose }: { customer: StaffCustomer; settings: Settings; onClose: () => void }) {
  const { putCustomer, refresh } = useStaff();
  const [order, setOrder] = useState(c.order);
  const [note, setNote] = useState(c.o_note);
  // The order on the sheet when this form opened. Another screen may change it while the form
  // is open (a quick sale on their bill, extra time at Done); saving then would undo that.
  const [openedWith, setOpenedWith] = useState(c.order);
  const changedElsewhere = JSON.stringify(openedWith) !== JSON.stringify(c.order);
  const reload = () => {
    setOrder(c.order);
    setNote(c.o_note);
    setOpenedWith(c.order);
  };
  const [paid, setPaid] = useState(String(c.balance_paid || ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const deposited = Boolean(c.booking?.deposit_paid);
  // What their booking paid: the deposit, or the full price on a full-price day.
  const paidToBook = c.booking ? { product: c.booking.product, deposit_amount: String(c.booking.pay_amount) } : null;
  const balance = computeBalance(pricesFor(settings, sessionProduct(c, c.booking), paidToBook), order, deposited);
  // Approved transfer slips are already paid; the box below is for money taken at the booth.
  const toCollect = Math.max(0, balance.due - c.paid_transfer);
  const paidNumber = Number(paid) || 0;

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, {
        method: "PATCH",
        body: { order: { ...order, note, balance_paid: paidNumber } },
      });
      putCustomer(out.customer);
      void refresh(true);
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border-2 border-[var(--tasa-navy)]/20 bg-white p-3">
      <ul className="divide-y divide-[var(--tasa-cream-deep)]">
        {ROWS.map(([key, label, hint]) => (
          <li key={key} className="flex items-center justify-between gap-3 py-2">
            <label htmlFor={`${c.id}-${key}`} className="cursor-default">
              <span className="block text-sm font-medium">{label}</span>
              {hint && <span className="text-xs text-[var(--tasa-muted)]">{hint}</span>}
            </label>
            <Stepper id={`${c.id}-${key}`} value={order[key]} max={99} onChange={(n) => setOrder((o) => ({ ...o, [key]: n }))} />
          </li>
        ))}
      </ul>

      <div className="mt-2 rounded-xl bg-[var(--tasa-cream)] px-4 py-3 text-sm">
        <ul className="space-y-1">
          {balance.lines.map((line) => (
            <li key={line.label} className="flex justify-between">
              <span>
                {line.label}
                {line.qty > 1 ? ` × ${line.qty}` : ""}
              </span>
              <span className="tabular-nums">{baht(line.amount)}</span>
            </li>
          ))}
          <li className={`flex justify-between ${deposited ? "text-emerald-700" : "text-[var(--tasa-red)]"}`}>
            <span>{deposited ? (c.booking?.full_price ? "Paid to book" : "Deposit paid") : "No deposit paid"}</span>
            <span className="tabular-nums">− {baht(balance.deposit)}</span>
          </li>
          {c.paid_transfer > 0 && (
            <li className="flex justify-between text-emerald-700">
              <span>Paid by transfer slip</span>
              <span className="tabular-nums">− {baht(c.paid_transfer)}</span>
            </li>
          )}
        </ul>
        <p className="mt-2 flex items-baseline justify-between border-t border-[var(--tasa-cream-deep)] pt-2 font-bold text-[var(--tasa-navy)]">
          <span>To collect now</span>
          <span className="text-2xl tabular-nums text-[var(--tasa-red)]">{baht(toCollect)}</span>
        </p>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${c.id}-paid`} className="text-sm font-semibold text-[var(--tasa-navy)]">
            Paid at the booth (฿)
          </label>
          <div className="mt-1 flex gap-2">
            <input id={`${c.id}-paid`} inputMode="numeric" value={paid} onChange={(e) => setPaid(e.target.value.replace(/\D/g, ""))} placeholder="0" className={inputClass} />
            <button type="button" onClick={() => setPaid(String(toCollect))} className={`${btn.small} shrink-0`}>
              In full
            </button>
          </div>
        </div>
        <div>
          <label htmlFor={`${c.id}-note`} className="text-sm font-semibold text-[var(--tasa-navy)]">
            Note
          </label>
          <input id={`${c.id}-note`} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={`${inputClass} mt-1`} />
        </div>
      </div>

      {paidNumber > 0 && paidNumber !== toCollect && (
        <Notice tone="warn" className="mt-2">
          The amount paid ({baht(paidNumber)}) is not the amount to collect ({baht(toCollect)}).
        </Notice>
      )}
      {c.pay_status === "waiting" && (
        <Notice tone="warn" className="mt-2">
          {c.name || "The customer"} sent a transfer slip for {baht(c.pay_amount)}. Check it on this card or in Slips before you take money, so they do not pay twice.
        </Notice>
      )}
      {changedElsewhere && (
        <Notice tone="warn" className="mt-2">
          This order was changed on another screen (a quick sale on their bill, or extra time) while this form was open.{" "}
          <button type="button" onClick={reload} className={`${btn.small} ml-1`}>
            Load the new order
          </button>{" "}
          before you save, or that change is lost.
        </Notice>
      )}
      {error && (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      )}

      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => void save()} disabled={busy || changedElsewhere} className={`${btn.navy} flex-1`}>
          {busy ? "Saving…" : "Save order"}
        </button>
        <button type="button" onClick={onClose} disabled={busy} className={btn.ghost}>
          Close
        </button>
      </div>
    </div>
  );
}
