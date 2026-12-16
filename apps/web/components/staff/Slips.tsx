"use client";

import Link from "next/link";
import { useState } from "react";
import { QueueNumber } from "@/components/booth/QueueNumber";
import { Eyebrow, Notice, SlipKindBadge, TimeslotBadge, btn } from "@/components/ui";
import { baht } from "@/lib/labels";
import { PRODUCTS, depositWords, productInfo, sessionProduct } from "@/lib/products";
import { paymentOf } from "@/lib/staffList";
import type { StaffCustomer } from "@/lib/view";
import { BagCard } from "./Bags";
import { DECISION_LINE, ORDER_DECISION_LINE, OrderSlipDecision, SlipDecision, SlipImage, mailLine, type DecisionOutcome } from "./SlipDecision";
import { useStaff } from "./StaffData";

/** A decision made on this page. Its slip leaves the list below at once, so what happened is kept here. */
export type Decided = {
  key: number;
  customerId: string;
  name: string;
  day: string;
  slot: string;
  whatsapp: string;
  outcome: DecisionOutcome;
  /** In place of the usual words, for a slip that was not a deposit. */
  line?: string;
};

// A decision whose email could not be sent is never cleared in bulk: someone has to read it.
const emailFailed = (d: Decided) => mailLine(d.outcome.email).tone === "error";

/** The decisions made since this page was opened, newest first. A failed email is shown as an error. */
export function JustDecided({ entries, onDismiss, onDismissRest }: { entries: Decided[]; onDismiss: (key: number) => void; onDismissRest: () => void }) {
  if (entries.length === 0) return null;
  const failures = entries.filter(emailFailed).length;
  return (
    <section className="mt-4" aria-label="Just decided">
      <div className="flex items-center justify-between gap-3">
        <Eyebrow>Just decided</Eyebrow>
        {entries.length - failures > 1 && (
          <button type="button" onClick={onDismissRest} className={btn.small}>
            {failures > 0 ? "Dismiss all but failed emails" : "Dismiss all"}
          </button>
        )}
      </div>
      <ul className="mt-2 space-y-2">
        {entries.map((d) => {
          const mail = mailLine(d.outcome.email);
          return (
            <li key={d.key}>
              <Notice tone={mail.tone}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0">
                    <strong>{d.name || "(no name)"}</strong>
                    {d.day ? ` · ${d.day} · ${d.slot}` : ""}
                  </p>
                  <button type="button" onClick={() => onDismiss(d.key)} className={`${btn.small} shrink-0`}>
                    Dismiss
                  </button>
                </div>
                <p className="mt-1">
                  {d.line ?? DECISION_LINE[d.outcome.action]} {mail.text}
                </p>
                {mail.tone === "error" && (
                  <p className="mt-1 font-semibold">
                    {d.whatsapp ? `Their WhatsApp number: ${d.whatsapp}.` : "They gave no WhatsApp number."} You can send the email again from their card.
                  </p>
                )}
                <Link href={`/staff?find=${encodeURIComponent(d.customerId)}`} className="mt-1 inline-block text-xs font-semibold text-[var(--tasa-navy)] underline">
                  Open customer
                </Link>
              </Notice>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Every slip waiting to be checked, oldest slot first. */
export function Slips() {
  const { data } = useStaff();
  // Lives as long as this page is open: it is not part of the data that is read again.
  const [decided, setDecided] = useState<Decided[]>([]);
  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;

  const waiting = data.customers
    .filter((c) => c.status === "slip_submitted" && c.booking)
    .sort((a, b) => `${a.booking!.date} ${a.booking!.time}`.localeCompare(`${b.booking!.date} ${b.booking!.time}`));

  // The deposits to look for: one amount, or one for each session when they differ. An
  // outdoor slip can be waiting even after the team has closed outdoor to new bookings.
  const products = PRODUCTS.map((p) => productInfo(data.settings, p)).filter((p) => p.open || waiting.some((c) => c.booking!.product === p.id));

  // Slips for the rest of the order, oldest first.
  const orders = data.customers.filter((c) => c.pay_status === "waiting").sort((a, b) => a.pay_sent_at.localeCompare(b.pay_sent_at));
  // Slips for a bag drop-off, oldest first. They can be checked here or on the Bags tab.
  const bagSlips = data.bags.filter((b) => b.stage === "waiting").reverse();

  const keep = (c: StaffCustomer, outcome: DecisionOutcome, line?: string) =>
    setDecided((list) => [
      { key: (list[0]?.key ?? 0) + 1, customerId: c.id, name: c.name, day: c.booking?.day_label ?? "", slot: c.booking?.time_label ?? "", whatsapp: c.whatsapp, outcome, line },
      ...list,
    ]);

  return (
    <>
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Slips to check</h1>
      {(waiting.length > 0 || orders.length === 0) && (
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">
        Check that each deposit slip shows a transfer of <strong>{depositWords(products)}</strong> (a slot on a full-price day: the full price on its card)
        {data.settings.promptpay_account_name ? (
          <>
            {" "}
            to <strong>{data.settings.promptpay_account_name}</strong>
          </>
        ) : null}
        . Approving confirms the slot and emails the customer.
      </p>
      )}

      <JustDecided
        entries={decided}
        onDismiss={(key) => setDecided((list) => list.filter((d) => d.key !== key))}
        onDismissRest={() => setDecided((list) => list.filter(emailFailed))}
      />

      {orders.length > 0 && (
        <section className="mt-6" aria-label="Slips for the order">
          <h2 className="text-lg font-bold text-[var(--tasa-navy)]">Slips for the order</h2>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">
            Customers paying the rest of their order at the booth. Each card says the amount. Approving counts the money as paid; no email is sent.
          </p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {orders.map((c) => {
              const owedNow = paymentOf(c).owed;
              return (
                <li key={c.pay_slip_id} className="rounded-2xl border-2 border-[var(--tasa-cream-deep)] bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <QueueNumber no={c.queue_no} size="sm" />
                    <h3 className="text-lg font-bold text-[var(--tasa-navy)]">{c.name}</h3>
                    <SlipKindBadge kind={sessionProduct(c, c.booking)} />
                  </div>
                  <p className="mt-0.5 truncate text-sm text-[var(--tasa-muted)]">{[c.booking?.ref_no, c.program, c.student_id, c.whatsapp].filter(Boolean).join(" • ")}</p>
                  <Eyebrow className="mt-3">Slip for the order · should show {baht(c.pay_amount)}</Eyebrow>
                  {owedNow !== c.pay_amount && (
                    <Notice tone="warn" className="mt-2">
                      The order changed after this slip was sent: they owe {baht(owedNow)} now. Approving adds {baht(c.pay_amount)}.
                    </Notice>
                  )}
                  <SlipImage slipId={c.pay_slip_id} className="mt-2 max-h-[28rem]" />
                  <div className="mt-3">
                    <OrderSlipDecision
                      customerId={c.id}
                      slipId={c.pay_slip_id}
                      onDecided={(action) => keep(c, { claimId: "", action, email: null }, ORDER_DECISION_LINE[action])}
                    />
                  </div>
                  <Link href={`/staff?find=${encodeURIComponent(c.id)}`} className="mt-3 inline-block text-xs font-semibold text-[var(--tasa-navy)] underline">
                    Open customer
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {bagSlips.length > 0 && (
        <section className="mt-6" aria-label="Slips for a bag drop-off">
          <h2 className="text-lg font-bold text-[var(--tasa-navy)]">Slips for a bag drop-off</h2>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">The same as on the Bags tab. Approving gives the drop-off its number.</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {bagSlips.map((b) => (
              <BagCard key={b.bag_id} bag={b} mark />
            ))}
          </div>
        </section>
      )}

      {(orders.length > 0 || bagSlips.length > 0) && waiting.length > 0 && <h2 className="mt-6 text-lg font-bold text-[var(--tasa-navy)]">Deposit slips</h2>}
      {waiting.length === 0 ? (
        orders.length > 0 || bagSlips.length > 0 ? null : (
        <div className="mt-4 rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-10 text-center text-sm text-[var(--tasa-muted)]">
          No slips are waiting. New ones appear here by themselves.
        </div>
        )
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {waiting.map((c) => (
            <li key={c.booking!.claim_id} className="rounded-2xl border-2 border-[var(--tasa-cream-deep)] bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[var(--tasa-navy)]">{c.name}</h2>
                <SlipKindBadge kind={c.booking!.product === "outdoor" ? "outdoor" : "studio"} />
                <TimeslotBadge day={c.booking!.day_label} slot={c.booking!.time_label} />
              </div>
              <p className="mt-0.5 truncate text-sm text-[var(--tasa-muted)]">{[c.program, c.student_id, c.whatsapp].filter(Boolean).join(" • ")}</p>
              <Eyebrow className="mt-3">
                {c.booking!.full_price ? "Full-price slip" : "Deposit slip"} · should show {baht(c.booking!.pay_amount)}
              </Eyebrow>
              <SlipImage slipId={c.booking!.slip_id} className="mt-2 max-h-[28rem]" />
              <div className="mt-3">
                <SlipDecision claimId={c.booking!.claim_id} onDecided={(outcome) => keep(c, outcome)} />
              </div>
              <Link href={`/staff?find=${encodeURIComponent(c.id)}`} className="mt-3 inline-block text-xs font-semibold text-[var(--tasa-navy)] underline">
                Open customer
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
