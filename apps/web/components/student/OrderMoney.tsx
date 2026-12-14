import Link from "next/link";
import { Card, Eyebrow, Notice, btn } from "@/components/ui";
import { baht } from "@/lib/labels";
import { depositOff } from "@/lib/orderPay";
import type { MyView } from "@/lib/view";

/**
 * The money for the booking: before the booth, an estimate from the add-ons asked for; once
 * staff save the order, that order with what was paid and what is still owed.
 */
export function OrderLines({ view }: { view: MyView }) {
  const e = view.estimate;
  const pay = view.payment;
  if (!e) return null;
  const saved = Boolean(pay?.saved);
  const off = view.status ? depositOff({ status: view.status, estimateDeposit: e.deposit, productDeposit: view.product.deposit, saved }) : null;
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
            <span>Deposit {off.state === "paid" ? "paid" : "(being checked)"}</span>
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

/** At the top of the booking page while something is owed for the order, or a slip for it is being checked. */
export function PaymentDue({ view }: { view: MyView }) {
  const pay = view.payment;
  if (!pay?.saved) return null;
  if (pay.slip === "waiting") {
    return (
      <Card>
        <Eyebrow>Payment for your order</Eyebrow>
        <p className="mt-1 text-lg font-bold text-[var(--tasa-navy)]">Slip received — being checked</p>
        <p className="mt-1 text-sm text-[var(--tasa-muted)]">
          A TASA member is checking your slip for {baht(pay.slip_amount)}. This page updates by itself.
        </p>
        <Link href="/pay/order" className={`${btn.ghost} mt-3 w-full`}>
          Upload a different slip
        </Link>
      </Card>
    );
  }
  if (pay.owed <= 0) return null;
  return (
    <Card className="border-[var(--tasa-red)]">
      <Eyebrow>Payment for your order</Eyebrow>
      {pay.slip === "rejected" && (
        <Notice tone="warn" className="mt-2">
          <strong>We could not accept your slip.</strong> {pay.reason}
        </Notice>
      )}
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <p className="text-lg font-bold text-[var(--tasa-navy)]">Still to pay</p>
        <p className="text-3xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(pay.owed)}</p>
      </div>
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">TASA staff saved your order at the booth. Pay by PromptPay and upload the slip, or pay the staff at the booth.</p>
      <Link href="/pay/order" className={`${btn.primary} mt-3 w-full`}>
        {pay.slip === "rejected" ? "Upload a new slip" : `Pay ${baht(pay.owed)} by PromptPay`}
      </Link>
    </Card>
  );
}
