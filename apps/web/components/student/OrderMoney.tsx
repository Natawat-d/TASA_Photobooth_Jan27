"use client";

import { useState } from "react";
import { Card, Eyebrow, Notice, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { depositOff } from "@/lib/orderPay";
import type { MyView } from "@/lib/view";
import { PromptPayCard, SlipUploadCard } from "./PromptPay";

/**
 * The money for the booking: before the booth, an estimate from the add-ons asked for; once
 * staff save the order, that order with what was paid and what is still owed.
 */
export function OrderLines({ view }: { view: MyView }) {
  const e = view.estimate;
  const pay = view.payment;
  if (!e) return null;
  const saved = Boolean(pay?.saved);
  const off = view.status ? depositOff({ status: view.status, estimateDeposit: e.deposit, productDeposit: view.booking?.pay_amount ?? view.product.deposit, saved }) : null;
  // Someone who can still book is told what a deposit would do; nothing is taken off until they pay it.
  const canBook = !saved && !off && (view.status === "registered" || view.status === "slot_held" || view.status === "slip_rejected");
  return (
    <div className="text-sm">
      <ul className="space-y-1">
        {e.lines.map((line) => (
          <li key={line.label} className="flex justify-between">
            <span>
              {line.label}
              {line.qty > 1 ? ` × ${line.qty}` : ""}
            </span>
            <span className="tabular-nums">{baht(line.amount)}</span>
          </li>
        ))}
        {/* Only a deposit that was sent is taken off: without one, everything is paid at the booth. */}
        {off && (
          <li className={`flex justify-between ${off.state === "paid" ? "text-emerald-700" : "text-[var(--tasa-muted)]"}`}>
            <span>
              {view.booking?.full_price ? "Paid to book" : "Deposit"} {off.state === "paid" ? (view.booking?.full_price ? "" : "paid") : "(being checked)"}
            </span>
            <span className="tabular-nums">− {baht(off.amount)}</span>
          </li>
        )}
        {saved && pay!.paid > 0 && (
          <li className="flex justify-between text-emerald-700">
            <span>Already paid</span>
            <span className="tabular-nums">− {baht(pay!.paid)}</span>
          </li>
        )}
      </ul>
      {saved ? (
        <p className={`mt-2 flex justify-between border-t border-[var(--tasa-cream-deep)] pt-2 font-bold ${pay!.owed > 0 ? "text-[var(--tasa-red)]" : "text-emerald-700"}`}>
          <span>{pay!.owed > 0 ? "Still to pay" : "Paid in full ✓"}</span>
          <span className="tabular-nums">{baht(pay!.owed)}</span>
        </p>
      ) : (
        <>
          <p className="mt-2 flex justify-between border-t border-[var(--tasa-cream-deep)] pt-2 font-bold text-[var(--tasa-navy)]">
            <span>To pay at the booth</span>
            <span className="tabular-nums">{baht(Math.max(0, e.total - (off?.amount ?? 0)))}</span>
          </p>
          <p className="mt-1 text-xs text-[var(--tasa-muted)]">
            An estimate. You can change your add-ons at the booth.
            {canBook ? ` If you pay the ${baht(view.product.deposit)} deposit to book a slot, it comes off this.` : ""}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * At the top of the booking page while something is owed for the order, or a slip for it is
 * being checked: the amount, the PromptPay QR and the place to attach the slip, right here.
 * Each session is paid on its own.
 */
export function PaymentDue({ view, onChange }: { view: MyView; onChange: (next: MyView) => void }) {
  const pay = view.payment;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [again, setAgain] = useState(false);
  if (!pay?.saved) return null;
  const session = view.rounds.length > 1 && view.customer ? ` for session ${view.customer.round}` : "";

  const send = async (image: string) => {
    setBusy(true);
    setError("");
    try {
      onChange(await api<MyView>("/api/slip", { method: "POST", body: { image, for: "order" } }));
      setAgain(false);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  if (pay.slip === "waiting" && !again) {
    return (
      <Card>
        <Eyebrow>Payment{session}</Eyebrow>
        <p className="mt-1 text-lg font-bold text-[var(--tasa-navy)]">Slip received — being checked</p>
        <p className="mt-1 text-sm text-[var(--tasa-muted)]">
          A TASA member is checking your slip for {baht(pay.slip_amount)}. This page updates by itself.
        </p>
        <button type="button" onClick={() => setAgain(true)} className={`${btn.ghost} mt-3 w-full`}>
          Attach a different slip
        </button>
      </Card>
    );
  }
  if (pay.owed <= 0 && !again) return null;
  const amount = pay.owed > 0 ? pay.owed : pay.slip_amount;
  return (
    <>
      <Card className="border-[var(--tasa-red)]">
        <Eyebrow>Payment{session}</Eyebrow>
        {pay.slip === "rejected" && (
          <Notice tone="warn" className="mt-2">
            <strong>We could not accept your slip.</strong> {pay.reason}
          </Notice>
        )}
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <p className="text-lg font-bold text-[var(--tasa-navy)]">Still to pay</p>
          <p className="text-3xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(amount)}</p>
        </div>
        <p className="mt-1 text-sm text-[var(--tasa-muted)]">
          Pay all of it by PromptPay, then attach the slip below. Staff check it, and this page says when it is accepted. Your pass shows this too.
        </p>
      </Card>
      <PromptPayCard amount={amount} settings={view.settings} alt="PromptPay QR code for your order" />
      <SlipUploadCard busy={busy} error={error} onSend={(image) => void send(image)} />
    </>
  );
}
