"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { QueueNumber } from "@/components/booth/QueueNumber";
import { Card, Eyebrow, Notice, SlotPanel, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { depositWords } from "@/lib/products";
import { countdown } from "@/lib/time";
import type { MyView } from "@/lib/view";
import { useServerNow } from "../useServerNow";
import { BagDropOff } from "./BagDropOff";
import { EarlyBirdNote } from "./EarlyBirdNote";
import { OrderLines, PaymentDue } from "./OrderMoney";
import { RefNumber } from "./RefNumber";
import { Sessions } from "./Sessions";
import { Steps } from "./Steps";
import { SwitchSession } from "./SwitchSession";

/** How often the page asks for news while it is on screen: staff actions show within seconds. */
const POLL_MS = 5_000;

export function MyStatus({ initial, qr }: { initial: MyView; qr: string }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const now = useServerNow(view.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [bagOpen, setBagOpen] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const next = await api<MyView>("/api/me");
      setView(next);
    } catch {
      // keep showing what we have; the next poll will try again
    }
  }, []);

  const status = view.status;
  // Whatever the status, staff can change it (give a slot, check in, save the order, start the
  // next session), so the page keeps asking while it is on screen, and at once when it comes back.
  const watched = Boolean(status);
  useEffect(() => {
    if (!watched) return;
    const now = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const poll = setInterval(now, POLL_MS);
    document.addEventListener("visibilitychange", now);
    window.addEventListener("focus", now);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", now);
      window.removeEventListener("focus", now);
    };
  }, [watched, refresh]);

  // The QR code is drawn on the server. When the reference number arrives while this page is
  // open, ask for the page again so that the code carries it.
  // The same when staff start a new session: it has a pass of its own.
  const refNo = view.booking?.ref_no ?? "";
  const drawKey = `${view.customer?.pass_code ?? ""}|${refNo}`;
  const drawnFor = `${initial.customer?.pass_code ?? ""}|${initial.booking?.ref_no ?? ""}`;
  useEffect(() => {
    if (drawKey !== drawnFor) router.refresh();
  }, [drawKey, drawnFor, router]);

  const holdUntil = view.booking?.status === "held" ? view.booking.hold_until : "";

  const left = countdown(holdUntil, now);
  useEffect(() => {
    if (holdUntil && left.over) void refresh();
  }, [holdUntil, left.over, refresh]);

  const giveUp = async () => {
    setAsking(false);
    setBusy(true);
    setError("");
    try {
      setView(await api<MyView>("/api/book", { method: "DELETE" }));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const c = view.customer;
  const b = view.booking;
  if (!c || !status) return null;
  const s = view.settings;
  const step = { registered: 2, slot_held: 3, slip_rejected: 3, slip_submitted: 3, confirmed: 4 }[status as string] ?? 5;
  const slotLine = b ? `${b.day_label} · ${b.time_label}` : "";
  /** "Outdoor session. " in front of a slot's note, when the team offers two kinds of session. */
  const session = b?.product_note ? <strong className="mr-1">{b.product_note}.</strong> : null;
  const deposit = baht(b?.pay_amount ?? view.product.deposit);

  return (
    <>
      {step <= 4 && <Steps current={step} />}
      <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-[var(--tasa-navy)]">
        Hi {c.name.split(" ")[0]}
        {c.round > 1 && <span className="rounded-full bg-[var(--tasa-navy)] px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-white">Session {c.round}</span>}
      </h1>

      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}

      <div className="mt-4 space-y-3">
        <PaymentDue view={view} onChange={setView} />

        {status === "registered" && (
          <Card>
            <Eyebrow>Next step</Eyebrow>
            <p className="mt-1 text-lg font-bold text-[var(--tasa-navy)]">What would you like to do?</p>
            {s.registration_open ? (
              <>
                <Link href="/book" className={`${btn.primary} mt-3 w-full`}>
                  📷 Book a photo session
                </Link>
                <p className="mt-1.5 text-xs text-[var(--tasa-muted)]">
                  Pick a time slot and{" "}
                  {view.only_full_price
                    ? "pay the full price, the session and your add-ons, to keep it"
                    : `pay the ${depositWords(view.products.length ? view.products : [view.product])} deposit to keep it${view.full_price_days.length > 0 ? ` (on ${view.full_price_days.join(" or ")}: the full price, the session and your add-ons)` : ""}`}
                  . Without a slot you can still come to the booth: staff take you when they are free, and you pay it all there.
                </p>
                <EarlyBirdNote early={view.early_bird} className="mt-3" />
              </>
            ) : (
              <Notice tone="warn" className="mt-3">
                Booking a photo session is closed right now.{s.contact ? ` Please contact TASA: ${s.contact}` : " Please contact the TASA team."}
              </Notice>
            )}
            {view.bag?.can_request && (
              <>
                <button type="button" onClick={() => setBagOpen((n) => n + 1)} className={`${btn.navy} mt-4 w-full`}>
                  🧳 Bag drop-off
                </button>
                <p className="mt-1.5 text-xs text-[var(--tasa-muted)]">Leave your bags with TASA: {baht(view.bag.price)} a bag, any size.</p>
              </>
            )}
          </Card>
        )}

        {status === "slot_held" && b && (
          <>
            <SlotPanel eyebrow="Held for you — not confirmed yet" time={slotLine} right={<span className="text-right text-2xl font-bold tabular-nums text-[var(--tasa-gold)]">{left.label}</span>}>
              {session}
              {b.full_price ? `Pay the full price, ${deposit} (the session and your add-ons),` : `Pay the ${deposit} deposit`} and upload your slip before the time runs out, or the slot goes
              back to everyone.
            </SlotPanel>
            <EarlyBirdNote early={view.early_bird} />
            <Link href="/pay" className={`${btn.primary} w-full`}>
              {b.full_price ? "Pay to book" : "Pay the deposit"}
            </Link>
            {asking ? (
              <Notice tone="warn">
                <p>Give up this slot? Someone else will be able to book it.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => void giveUp()} className={`${btn.primary} flex-1`}>
                    Yes, give it up
                  </button>
                  <button type="button" onClick={() => setAsking(false)} className={`${btn.ghost} flex-1`}>
                    Keep my slot
                  </button>
                </div>
              </Notice>
            ) : (
              <div className="flex gap-2">
                <Link href="/book" className={`${btn.ghost} flex-1`}>
                  Change slot
                </Link>
                <button type="button" onClick={() => setAsking(true)} disabled={busy} className={`${btn.ghost} flex-1`}>
                  Give up slot
                </button>
              </div>
            )}
          </>
        )}

        {status === "slip_rejected" && b && (
          <>
            <Notice tone="warn">
              <strong>We could not accept your slip.</strong> {b.reject_reason}
            </Notice>
            <SlotPanel eyebrow="Still held for you" time={slotLine} right={<span className="text-right text-lg font-bold tabular-nums text-[var(--tasa-gold)]">{left.label}</span>}>
              {session}
              Upload a new slip before the time runs out to keep this slot.
            </SlotPanel>
            <EarlyBirdNote early={view.early_bird} />
            <Link href="/pay" className={`${btn.primary} w-full`}>
              Upload a new slip
            </Link>
          </>
        )}

        {status === "slip_submitted" && b && (
          <>
            <SlotPanel eyebrow="Slip received — being checked" time={slotLine}>
              {session}A TASA member will check your slip. You will get an email with your reference number when it is accepted, and this page updates by itself.
            </SlotPanel>
            <EarlyBirdNote early={view.early_bird} />
            <Link href="/pay" className={`${btn.ghost} w-full`}>
              Upload a different slip
            </Link>
          </>
        )}

        {status === "confirmed" && b && (
          <>
            <SlotPanel
              eyebrow={
                <>
                  Your slot{" "}
                  {b.deposit_paid ? (
                    <span className="rounded-full bg-emerald-500/90 px-1.5 py-0.5 text-[9px] tracking-[0.1em] text-white">✓ Deposited</span>
                  ) : (
                    <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] tracking-[0.1em] text-white">Booked by TASA · no deposit</span>
                  )}
                </>
              }
              time={slotLine}
            >
              {session}
              Please come a few minutes early. If you are more than {s.late_minutes} minutes late, your slot may be given to someone else.
            </SlotPanel>
            <EarlyBirdNote early={view.early_bird} />
            <Card className="text-center">
              {refNo ? <RefNumber value={refNo} /> : <Eyebrow>Your pass</Eyebrow>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR code of your booth pass" width={200} height={200} className="mx-auto mt-2 rounded-lg" />
              <p className="mt-2 text-sm text-[var(--tasa-muted)]">{refNo ? "At the booth, tell TASA staff this number or show them this code." : "Show this code to TASA staff at the booth."}</p>
              <Link href={`/pass/${c.pass_code}`} className={`${btn.navy} mt-3 w-full`}>
                Open my pass
              </Link>
            </Card>
          </>
        )}

        {b && !view.booth && (status === "slot_held" || status === "slip_submitted" || status === "confirmed") && (
          <SwitchSession view={view} onChange={setView} />
        )}

        {view.booth && (
          <Card className={view.booth.shooting ? "border-[var(--tasa-red)]" : ""}>
            <div className="flex items-center gap-4">
              {view.booth.queue_no !== null && <QueueNumber no={view.booth.queue_no} size="lg" />}
              <div className="min-w-0">
                <Eyebrow>{view.booth.shooting ? "Your turn at the camera" : "You are at"}</Eyebrow>
                <p className="mt-0.5 text-2xl font-bold text-[var(--tasa-navy)]">
                  {view.booth.station || "The booth"}
                  {view.booth.shooting && view.booth.minutes_left !== null && (
                    <span className="ml-2 whitespace-nowrap text-lg font-semibold text-[var(--tasa-red)]">
                      · {view.booth.minutes_left > 0 ? `${view.booth.minutes_left} min left` : "finishing up"}
                    </span>
                  )}
                </p>
                {!view.booth.shooting && view.booth.next && <p className="text-sm text-[var(--tasa-muted)]">Next: {view.booth.next}</p>}
              </div>
            </div>
            <p className="mt-3 text-sm text-[var(--tasa-muted)]">
              {view.booth.shooting ? "Smile! " : `You are checked in${b ? ` for ${b.time_label}` : ""}. Staff call you by your queue number. `}
              This page updates by itself.
            </p>
          </Card>
        )}
        {status === "done" && (
          <Notice tone="ok">
            Thank you for coming! Your photos will be sent to <strong>{c.photo_email || c.email}</strong>.
          </Notice>
        )}
        {status === "no_show" && (
          <Notice tone="warn">
            You were marked as not arrived for your slot.{s.contact ? ` Please contact TASA: ${s.contact}` : " Please contact the TASA team."}
          </Notice>
        )}
        {status === "cancelled" && (
          <Notice tone="warn">
            Your booking was cancelled.{s.contact ? ` Please contact TASA: ${s.contact}` : " Please contact the TASA team if this is a mistake."}
          </Notice>
        )}

        <div id="bag-drop-off" className="scroll-mt-4">
          <BagDropOff view={view} onChange={setView} open={bagOpen} />
        </div>

        <Sessions view={view} onChange={setView} />

        <Card>
          <div className="flex items-center justify-between">
            <Eyebrow>Your details</Eyebrow>
            <Link href="/register" className="text-xs font-semibold text-[var(--tasa-navy)] underline">
              Edit
            </Link>
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            {[
              ["Name", c.name],
              ["Student ID", c.student_id],
              ["Program", c.program],
              ["Photos go to", c.photo_email || c.email],
              ["WhatsApp", c.whatsapp],
              ["Signed in as", c.email],
            ]
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--tasa-muted)]">{label}</dt>
                  <dd className="mt-0.5 truncate">{value}</dd>
                </div>
              ))}
          </dl>
          {view.estimate && (
            <div className="mt-4 border-t border-[var(--tasa-cream-deep)] pt-3">
              {view.payment?.saved && <Eyebrow className="mb-2">{view.rounds.length > 1 ? `Session ${c.round}: your order, as saved at the booth` : "Your order, as saved at the booth"}</Eyebrow>}
              <OrderLines view={view} />
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
