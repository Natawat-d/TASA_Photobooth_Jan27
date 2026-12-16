"use client";

import { useState, type ReactNode } from "react";
import { PicksLine } from "@/components/booth/ChoicePicker";
import { QueueNumber } from "@/components/booth/QueueNumber";
import { DepositedBadge, EarlyBirdBadge, Eyebrow, Notice, OutdoorBadge, Pill, SlotPanel, StatusPill, TimeslotBadge, btn } from "@/components/ui";
import { sessionProduct } from "@/lib/products";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { reminderStuck } from "@/lib/reminders";
import { paymentOf, phoneLinks } from "@/lib/staffList";
import { countdown, formatDateTime } from "@/lib/time";
import type { Settings } from "@/lib/types";
import type { StaffCustomer } from "@/lib/view";
import { CopyButton } from "./CopyButton";
import { DepositPaid } from "./DepositPaid";
import { FolderLink } from "./FolderLink";
import { DetailsForm } from "./DetailsForm";
import { EmailComposer } from "./EmailComposer";
import { OrderForm } from "./OrderForm";
import { PhoneLinks } from "./PhoneLinks";
import { PicksPanel } from "./PicksPanel";
import { MoveButtons } from "./MoveButtons";
import { ProgressButtons } from "./ProgressButtons";
import { OrderSlipDecision, SlipDecision, SlipImage, mailLine, type ClaimReply, type DecisionOutcome } from "./SlipDecision";
import { SlotAssign } from "./SlotAssign";
import { useStaff } from "./StaffData";

/** One labelled detail. `below` adds a line under the value (the phone links under a number). */
function Field({ label, value, copyable, below }: { label: string; value: string; copyable?: boolean; below?: ReactNode }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--tasa-muted)]">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-2 text-[var(--tasa-ink)]">
        <span className="truncate">{value}</span>
        {copyable && <CopyButton value={value} />}
      </dd>
      {below && <dd className="mt-1">{below}</dd>}
    </div>
  );
}

function OrderSummary({ c }: { c: StaffCustomer }) {
  // Prints always show, with how many of them are free (an Early Bird's); frames when asked for.
  const rows = [
    { label: "Prints", qty: c.asked.all_prints, note: `${c.asked.free_prints} free` },
    { label: "Minimal frames", qty: c.minimal_frames, note: "" },
    { label: "Luxury frames", qty: c.luxury_frames, note: "" },
  ].filter((r) => r.label === "Prints" || r.qty > 0);
  return (
    <div className="mt-4 overflow-hidden rounded-xl border-2 border-[var(--tasa-navy)]/15 bg-white">
      <div className="bg-[var(--tasa-navy)] px-4 py-1.5">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-[var(--tasa-gold)]">Asked for when registering</p>
      </div>
      <ul className="divide-y divide-[var(--tasa-cream-deep)] px-4">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between py-2.5">
            <span className="text-sm font-medium">
              {r.label}
              {r.note && <span className="ml-2 text-xs font-normal text-[var(--tasa-muted)]">({r.note})</span>}
            </span>
            <span className="flex items-baseline gap-0.5 font-bold tabular-nums text-[var(--tasa-red)]">
              <span className="text-sm text-[var(--tasa-muted)]">×</span>
              <span className="text-2xl">{r.qty}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const isJunkNote = (note: string) => ["", "na", "n/a", "no", "none", "nothing", "nil", "-"].includes(note.trim().toLowerCase());

type Panel = "" | "order" | "slot" | "email" | "details" | "picks";

export function CustomerCard({ customer: c, settings, expanded, onToggle }: { customer: StaffCustomer; settings: Settings; expanded: boolean; onToggle: () => void }) {
  const { data, now, putCustomer, refresh } = useStaff();
  const choices = data?.choices ?? [];
  const [panel, setPanel] = useState<Panel>("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [decided, setDecided] = useState<DecisionOutcome | null>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState<{ claimId: string; tone: "ok" | "warn" | "error"; text: string } | null>(null);
  const b = c.booking;
  const confirmed = b?.status === "confirmed";
  // A slot staff gave without the box is confirmed with no deposit: the whole price is paid here.
  const deposited = Boolean(b?.deposit_paid);
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? "" : p));

  // How the email about this booking went. The sheet's own note comes first. If that note could
  // not be written, what the server answered to the decision made on this card stands in for it,
  // for as long as the booking is still the way that decision left it.
  const answered = decided && b && decided.claimId === b.claim_id && b.status === (decided.action === "approve" ? "confirmed" : "held") ? decided.email : null;
  const emailStatus = b?.email_status || (answered ? (answered.sent ? "sent" : answered.dry_run ? "test" : "failed") : "");
  const emailName = confirmed ? "confirmation email" : "email about the rejected slip";
  const resentHere = resent && resent.claimId === b?.claim_id ? resent : null;

  const sendAgain = async (claimId: string) => {
    setResending(true);
    setResent(null);
    try {
      const out = await api<ClaimReply>(`/api/staff/claims/${encodeURIComponent(claimId)}`, { method: "POST", body: { action: "notify" } });
      const mail = mailLine(out.email);
      setResent({ claimId, tone: mail.tone, text: mail.tone === "error" ? "Tried again just now: the email still could not be sent." : mail.text });
      await refresh(true);
    } catch (e) {
      setResent({ claimId, tone: "error", text: messageOf(e) });
      void refresh(true);
    } finally {
      setResending(false);
    }
  };

  const setTest = async (test: boolean) => {
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { test } });
      putCustomer(out.customer);
      void refresh(true);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const setCancelled = async (cancelled: boolean) => {
    setAsking(false);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { cancelled } });
      putCustomer(out.customer);
      void refresh(true);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  return (
    <li id={`customer-${c.id}`} className="overflow-hidden rounded-2xl border-2 border-[var(--tasa-cream-deep)] bg-white shadow-sm transition hover:border-[var(--tasa-navy)]/30">
      <div className="flex items-start transition hover:bg-[var(--tasa-cream)]/60">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex min-w-0 flex-1 items-start justify-between gap-3 py-3.5 pl-4 pr-2 text-left">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <QueueNumber no={c.queue_no} size="sm" />
            <h2 className="truncate text-lg font-bold text-[var(--tasa-navy)]">{c.name || "(no name)"}</h2>
            {c.round > 1 && <span className="rounded-full bg-[var(--tasa-navy)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Session {c.round}</span>}
            {c.test === "yes" && <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Test</span>}
            <StatusPill status={c.status} />
            {c.early_bird && <EarlyBirdBadge />}
            {deposited && <DepositedBadge />}
            {b && <TimeslotBadge day={b.day_label} slot={b.time_label} />}
            <OutdoorBadge product={sessionProduct(c, b)} />
            {emailStatus === "failed" && <Pill tone="red">Email not sent</Pill>}
            {c.pay_status === "waiting" && <Pill tone="gold">Order slip to check</Pill>}
          </div>
          <p className="mt-0.5 truncate text-sm text-[var(--tasa-muted)]">{[b?.ref_no, c.program, c.student_id, c.source === "walk-in" ? "Walk-in" : ""].filter(Boolean).join(" • ")}</p>
        </div>
        <span className="mt-1 text-xs text-[var(--tasa-navy)]/40" aria-hidden>
          {expanded ? "▾" : "▸"}
        </span>
      </button>
      <CopyButton value={c.name} label="Copy name" className="mr-3 mt-3.5" />
      </div>

      {expanded && (
        <div className="border-t border-[var(--tasa-cream-deep)] bg-[var(--tasa-cream)]/40 px-4 py-4">
          {error && (
            <Notice tone="error" className="mb-3">
              {error}
            </Notice>
          )}

          {b ? (
            <SlotPanel
              eyebrow={
                <>
                  {b.day_label} time slot
                  {deposited ? (
                    <span className="rounded-full bg-emerald-500/90 px-1.5 py-0.5 text-[9px] tracking-[0.1em] text-white">✓ Deposited</span>
                  ) : (
                    <span className="rounded-full bg-[var(--tasa-red)]/90 px-1.5 py-0.5 text-[9px] tracking-[0.1em] text-white">No deposit</span>
                  )}
                </>
              }
              time={b.time_label}
            >
              {b.status === "held" && `Held until ${formatDateTime(b.hold_until)} (${countdown(b.hold_until, now).label} left). `}
              {b.status === "held" && b.reject_reason && `Last slip rejected: ${b.reject_reason}`}
              {b.status === "submitted" && "A slip is waiting to be checked."}
              {confirmed && (
                <>
                  {deposited ? "Deposit received. The slot is theirs." : "Booked by staff with no deposit: the slot is theirs, and they pay everything at the booth."}
                  {b.ref_no && (
                    <>
                      {" "}
                      Reference number: <strong className="whitespace-nowrap tabular-nums text-[var(--tasa-gold)]">{b.ref_no}</strong>
                    </>
                  )}
                </>
              )}
            </SlotPanel>
          ) : (
            <div className="rounded-xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-3 text-center text-sm text-[var(--tasa-muted)]">
              No time slot. They can still be checked in, and pay it all at the booth.
            </div>
          )}
          {b?.status === "held" && <DepositPaid claimId={b.claim_id} name={c.name} onDecided={setDecided} />}

          {b && emailStatus === "failed" && (
            <Notice tone="error" className="mt-3">
              <p>
                <strong>The {emailName} could not be sent</strong>
                {b.email_at ? ` (${formatDateTime(b.email_at)})` : ""}.{" "}
                {confirmed
                  ? `${c.name || "The customer"} has had no email saying the slot is confirmed.`
                  : `${c.name || "The customer"} has had no email asking for a new slip, and the slot is only held until ${formatDateTime(b.hold_until)}.`}{" "}
                Please tell them yourself{c.whatsapp ? ` — WhatsApp ${c.whatsapp}` : ""}.
              </p>
              <button type="button" onClick={() => void sendAgain(b.claim_id)} disabled={resending} className={`${btn.ghost} mt-2`}>
                {resending ? "Sending…" : "Send the email again"}
              </button>
            </Notice>
          )}
          {b && emailStatus === "test" && !resentHere && <p className="mt-2 text-xs text-[var(--tasa-muted)]">Email not sent: the site is in email test mode.</p>}
          {b && emailStatus === "sent" && !resentHere && (
            <p className="mt-2 text-xs text-[var(--tasa-muted)]">
              The {emailName} was sent{b.email_at ? ` on ${formatDateTime(b.email_at)}` : ""}.
            </p>
          )}
          {resentHere && (
            <Notice tone={resentHere.tone} className="mt-2">
              {resentHere.text}
            </Notice>
          )}
          {b?.reminder_status === "sent" && (
            <p className="mt-2 text-xs text-[var(--tasa-muted)]">A reminder email was sent{b.reminder_at ? ` on ${formatDateTime(b.reminder_at)}` : ""}.</p>
          )}
          {b?.reminder_status === "test" && <p className="mt-2 text-xs text-[var(--tasa-muted)]">Reminder email not sent: the site is in email test mode.</p>}
          {/* A reminder that did not go out matters only while the person is still expected. */}
          {c.status === "confirmed" && b?.reminder_status === "failed" && (
            <Notice tone="warn" className="mt-2">
              The reminder email could not be sent{b.reminder_at ? ` (${formatDateTime(b.reminder_at)})` : ""}. The site tries again every few minutes until shortly before the slot. To be
              sure, phone them.
            </Notice>
          )}
          {c.status === "confirmed" && b && reminderStuck(b.reminder_status, b.reminder_at, now) && (
            <Notice tone="warn" className="mt-2">
              The reminder email may not have gone out: the site started sending it{b.reminder_at ? ` at ${formatDateTime(b.reminder_at)}` : ""} and never noted the result. It is not sent
              again, so that nobody gets it twice. To be sure, phone them.
            </Notice>
          )}

          <div className="mt-3 space-y-2">
            {c.place && c.place.kind !== "checkin" && (
              <p className="text-xs text-[var(--tasa-muted)]">
                Now at: <span className="font-bold text-[var(--tasa-navy)]">{c.place.name}</span>
              </p>
            )}
            <ProgressButtons customer={c} />
            <MoveButtons customer={c} />
          </div>

          {(c.picked_at || c.place?.kind === "choose") && (
            <div className="mt-3 rounded-xl border-2 border-[var(--tasa-navy)]/15 bg-white px-4 py-3">
              <Eyebrow>Props & pose</Eyebrow>
              {c.picked_at ? (
                <PicksLine choices={choices} picks={c.pick_ids} picked className="mt-1.5" />
              ) : (
                <p className="mt-1 text-sm font-semibold text-[var(--tasa-red)]">Still to choose.</p>
              )}
            </div>
          )}

          {b?.slip_id && (
            <div className="mt-4">
              <Eyebrow>Payment slip</Eyebrow>
              <SlipImage slipId={b.slip_id} className="mt-2 max-h-96" />
              {b.status === "submitted" && (
                <div className="mt-2">
                  <SlipDecision claimId={b.claim_id} onDecided={setDecided} />
                </div>
              )}
            </div>
          )}

          {c.pay_slip_id && c.pay_status === "waiting" && (
            <div className="mt-4">
              <Eyebrow>Slip for the order · should show {baht(c.pay_amount)}</Eyebrow>
              <SlipImage slipId={c.pay_slip_id} className="mt-2 max-h-96" />
              <div className="mt-2">
                <OrderSlipDecision customerId={c.id} slipId={c.pay_slip_id} />
              </div>
            </div>
          )}
          {c.pay_status === "rejected" && paymentOf(c).owed > 0 && (
            <p className="mt-3 text-xs text-[var(--tasa-muted)]">
              Their last slip for the order was rejected{c.pay_reason ? `: ${c.pay_reason}` : "."} They can send a new one from their booking page.
            </p>
          )}

          <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <Field label="Google account" value={c.email} />
            <Field label="Email for photos" value={c.photo_email} copyable />
            <Field label="WhatsApp" value={c.whatsapp} copyable below={phoneLinks(c.whatsapp) ? <PhoneLinks number={c.whatsapp} /> : null} />
            <Field label="Student ID" value={c.student_id} />
            {c.photo_folder_id && (
              <div className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--tasa-muted)]">Photos (Google Drive)</dt>
                <dd className="mt-0.5">
                  <FolderLink folderId={c.photo_folder_id} />
                </dd>
              </div>
            )}
          </dl>

          <OrderSummary c={c} />

          {!isJunkNote(c.notes) && (
            <div className="mt-4 rounded-lg border-l-4 border-[var(--tasa-red)] bg-[var(--tasa-gold-soft)]/60 px-3 py-2 text-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--tasa-red)]">Note ·</span> {c.notes}
            </div>
          )}

          <div className="mt-4 rounded-xl border-2 border-[var(--tasa-navy)]/15 bg-white px-4 py-3 text-sm">
            <div className="flex items-baseline justify-between">
              <Eyebrow>{c.order_saved_at ? "Order saved at the booth" : "Expected at the booth"}</Eyebrow>
              <span className="text-xl font-bold tabular-nums text-[var(--tasa-red)]">{baht(c.balance.due)}</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-[var(--tasa-navy)]">
              Prints: {c.order.all_prints} ({c.order.free_prints} free)
            </p>
            <p className="mt-1 text-xs text-[var(--tasa-muted)]">
              {c.balance.lines.map((l) => `${l.label}${l.qty > 1 ? ` × ${l.qty}` : ""} ${baht(l.amount)}`).join(" + ")}
              {c.balance.deposit > 0 ? ` − ${c.booking?.full_price ? "paid to book" : "deposit"} ${baht(c.balance.deposit)}` : ""}
            </p>
            {c.order_saved_at && (
              <p className={`mt-1 text-xs font-semibold ${paymentOf(c).state === "paid" ? "text-emerald-700" : "text-[var(--tasa-red)]"}`}>
                Paid at the booth: {baht(c.balance_paid)}
                {c.paid_transfer > 0 ? ` · by transfer slip: ${baht(c.paid_transfer)}` : ""}
                {c.paid_at ? ` · ${formatDateTime(c.paid_at)}` : ""}
                {c.o_note ? ` · ${c.o_note}` : ""}
              </p>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {(
              [
                ["picks", "Props & pose"],
                ["order", "Order & payment"],
                ["slot", b ? "Change slot" : "Give a slot"],
                ["email", c.photo_email_sent_at ? "Photos sent ✓" : "Photo email"],
                ["details", "Edit details"],
              ] as [Panel, string][]
            ).map(([key, label]) => (
              <button key={key} type="button" onClick={() => toggle(key)} aria-expanded={panel === key} className={`${panel === key ? btn.navy : btn.ghost} !px-2 !text-xs`}>
                {label}
              </button>
            ))}
          </div>

          {panel === "picks" && <PicksPanel customer={c} choices={choices} onClose={() => setPanel("")} />}
          {panel === "order" && <OrderForm customer={c} settings={settings} onClose={() => setPanel("")} />}
          {panel === "slot" && <SlotAssign customer={c} onClose={() => setPanel("")} />}
          {panel === "email" && <EmailComposer customer={c} onClose={() => setPanel("")} />}
          {panel === "details" && <DetailsForm customer={c} onClose={() => setPanel("")} />}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-[var(--tasa-muted)]/80">
            <span>
              Registered: {formatDateTime(c.created_at)}
              {c.photo_email_sent_at ? ` · Photos sent: ${formatDateTime(c.photo_email_sent_at)}` : ""}
            </span>
            <span className="flex items-center gap-3 normal-case tracking-normal">
              <a href={`/pass/${c.pass_code}`} target="_blank" rel="noreferrer" className="font-semibold text-[var(--tasa-navy)] underline">
                Open pass
              </a>
              <button type="button" onClick={() => void setTest(c.test !== "yes")} className="font-semibold text-[var(--tasa-navy)] underline">
                {c.test === "yes" ? "Not a test account" : "Make test account"}
              </button>
              {c.status === "cancelled" ? (
                <button type="button" onClick={() => void setCancelled(false)} className="font-semibold text-[var(--tasa-navy)] underline">
                  Bring back
                </button>
              ) : (
                <button type="button" onClick={() => setAsking(true)} className="font-semibold text-[var(--tasa-red)] underline">
                  Withdraw
                </button>
              )}
            </span>
          </div>

          {asking && (
            <Notice tone="warn" className="mt-2">
              <p>
                Withdraw {c.name} from the photo booth? Their slot, if any, becomes free, and everything else is reset: check-in, order and everything paid,
                in cash or by slip. Their record stays in the sheet and can be brought back, with nothing on it. This goes in the Log tab.
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void setCancelled(true)} className={`${btn.primary} flex-1`}>
                  Yes, withdraw
                </button>
                <button type="button" onClick={() => setAsking(false)} className={btn.ghost}>
                  Keep
                </button>
              </div>
            </Notice>
          )}
        </div>
      )}
    </li>
  );
}
