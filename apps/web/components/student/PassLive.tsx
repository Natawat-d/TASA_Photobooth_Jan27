"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChoicePicker, PicksLine } from "@/components/booth/ChoicePicker";
import { QueueNumber } from "@/components/booth/QueueNumber";
import { Eyebrow, Notice, SlotPanel, StatusPill, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { MAX_PICKS } from "@/lib/choices";
import { baht } from "@/lib/labels";
import type { PassView } from "@/lib/view";
import { PromptPayCard, SlipUploadCard } from "./PromptPay";
import { RefNumber } from "./RefNumber";

/** How often the pass asks for news while it is on screen: a move by staff shows within seconds. */
const POLL_MS = 5_000;

const LINE: Partial<Record<PassView["status"], string>> = {
  registered: "No time slot. You can still come: staff take you when they are free.",
  slot_held: "Deposit not paid yet — this slot is not confirmed.",
  slip_submitted: "Slip being checked — this slot is not confirmed yet.",
  slip_rejected: "Slip rejected — this slot is not confirmed.",
  no_show: "Marked as not arrived.",
  cancelled: "This booking was cancelled.",
};

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The stations of the day as a list, with the one the customer is at marked. */
function StationSteps({ pass }: { pass: PassView }) {
  const at = pass.at;
  if (at === null) return null;
  const here = pass.queue_no !== null || at > 0; // before check-in, the first station is "start here"
  return (
    <ol className="space-y-1" aria-label="The stations of the booth">
      {pass.stations.map((s, i) => {
        const done = i < at;
        const now = i === at;
        return (
          <li
            key={`${s.name}-${i}`}
            aria-current={now ? "step" : undefined}
            className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${now ? "bg-[var(--tasa-navy)] text-white shadow" : done ? "text-[var(--tasa-muted)]" : "text-[var(--tasa-ink)]"}`}
          >
            <span
              aria-hidden
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${now ? "bg-[var(--tasa-gold)] text-[var(--tasa-navy)]" : done ? "bg-emerald-600 text-white" : "bg-[var(--tasa-cream-deep)] text-[var(--tasa-navy)]"}`}
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={`min-w-0 flex-1 truncate text-sm ${now ? "font-bold" : done ? "line-through decoration-1" : "font-medium"}`}>{s.name}</span>
            {now && <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[var(--tasa-gold)]">{here ? "You are here" : "Start here"}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function PassLive({ code, initial, qr }: { code: string; initial: PassView; qr: string }) {
  const router = useRouter();
  const [pass, setPass] = useState(initial);
  // What is ticked on this screen. Null until the customer touches the list: until then the
  // list follows what is saved, so a change made by staff at the booth shows up here too.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        setPass(await api<PassView>(`/api/pass/${encodeURIComponent(code)}`));
      } catch {
        // keep showing the last known state
      }
    };
    const poll = setInterval(() => void load(), POLL_MS);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("focus", load);
    };
  }, [code]);

  // The QR code is drawn on the server: when the reference number arrives or goes while this
  // page is open, ask for the page again so that the code matches it.
  const refNo = pass.booking?.ref_no ?? "";
  const drawnFor = initial.booking?.ref_no ?? "";
  useEffect(() => {
    if (refNo !== drawnFor) router.refresh();
  }, [refNo, drawnFor, router]);

  // When staff (or they) start a newer session, this pass is for an earlier one: go to the new pass.
  const newer = pass.newer_pass;
  useEffect(() => {
    if (newer) router.replace(`/pass/${encodeURIComponent(newer)}`);
  }, [newer, router]);

  const picks = draft ?? pass.picks;
  const changed = draft !== null && !sameList(draft, pass.picks);
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      setPass(await api<PassView>(`/api/pass/${encodeURIComponent(code)}/picks`, { method: "POST", body: { picks } }));
      setDraft(null);
      setSaved(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const confirmed = pass.status === "confirmed";
  const atBooth = pass.status === "arrived" || pass.status === "shooting" || pass.status === "done";
  const finished = pass.at !== null && pass.at >= pass.stations.length;
  const station = pass.at !== null && !finished ? pass.stations[pass.at] : null;
  const next = pass.at !== null && pass.at + 1 < pass.stations.length ? pass.stations[pass.at + 1] : null;

  let headline = "";
  if (pass.status === "shooting") {
    const left = pass.minutes_left;
    headline = `It is your turn at the camera. Smile!${left === null ? "" : left > 0 ? ` About ${left} min left.` : " Finishing up."}`;
  }
  else if (finished) headline = pass.photos_sent ? "All done. Your photos have been emailed to you. Thank you for coming!" : "All done. Thank you for coming! Your photos will be emailed to you.";
  else if (atBooth && station) headline = `You are at: ${station.name}.${next ? ` Next: ${next.name}.` : ""}`;

  return (
    <div className="mx-auto max-w-sm overflow-hidden rounded-3xl border-2 border-[var(--tasa-navy)] bg-white shadow-lg">
      <div className="bg-[var(--tasa-navy)] px-5 py-4 text-center text-white">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[var(--tasa-gold)]">{pass.event_name} · Booth pass</p>
        <p className="mt-1 text-2xl font-bold">{pass.name}</p>
        {pass.round > 1 && <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--tasa-gold)]">Session {pass.round}</p>}
        <div className="mt-2">
          <StatusPill status={pass.status} />
        </div>
      </div>

      <div className="space-y-4 px-5 py-5">
        {pass.queue_no !== null && (
          <div className="flex items-center gap-4 rounded-2xl bg-[var(--tasa-cream)] px-4 py-3">
            <QueueNumber no={pass.queue_no} size="lg" />
            <div className="min-w-0">
              <Eyebrow>Your queue number</Eyebrow>
              <p className="text-sm font-semibold text-[var(--tasa-navy)]">{finished ? "Thank you!" : "Watch for it on the queue board."}</p>
            </div>
          </div>
        )}

        {pass.booking && !atBooth && (
          <SlotPanel eyebrow={confirmed ? "Your slot" : "Slot"} time={`${pass.booking.day_label} · ${pass.booking.time_label}`}>
            {pass.booking.product_note || undefined}
          </SlotPanel>
        )}
        {LINE[pass.status] && <Notice tone="warn">{LINE[pass.status]}</Notice>}
        {headline && <Notice tone="ok">{headline}</Notice>}
        <PassPayment pass={pass} code={code} onChange={setPass} />

        {pass.at !== null && (atBooth || confirmed) && (
          <div>
            <Eyebrow className="mb-1.5">{atBooth ? "Where you are" : "On the day"}</Eyebrow>
            <StationSteps pass={pass} />
          </div>
        )}

        {pass.board_open && (atBooth || confirmed) && (
          <Link href="/board" className={`${btn.ghost} w-full`}>
            See the live queue board
          </Link>
        )}

        {pass.has_choices && (pass.can_pick || pass.picked) && (
          <div className="rounded-2xl border-2 border-[var(--tasa-cream-deep)] p-3">
            <Eyebrow>Your props & pose</Eyebrow>
            {pass.can_pick ? (
              <>
                <p className="mb-3 mt-1 text-xs text-[var(--tasa-muted)]">
                  {pass.picked ? "You can change these until your shoot starts." : "Choose now and save time at the booth. Tick as many as you like, or none."}
                </p>
                <ChoicePicker
                  choices={pass.choices}
                  value={picks}
                  max={MAX_PICKS}
                  disabled={saving}
                  onChange={(next) => {
                    setDraft(next);
                    setSaved(false);
                  }}
                />
                {error && (
                  <Notice tone="error" className="mt-3">
                    {error}
                  </Notice>
                )}
                <button type="button" onClick={() => void save()} disabled={saving || (pass.picked && !changed)} className={`${btn.primary} mt-3 w-full`}>
                  {saving ? "Saving…" : pass.picked && !changed ? (saved ? "Saved ✓" : "Saved") : picks.length === 0 ? "Save: no props, no special pose" : `Save ${picks.length} ${picks.length === 1 ? "choice" : "choices"}`}
                </button>
              </>
            ) : (
              <PicksLine choices={pass.choices} picks={pass.picks} picked={pass.picked} className="mt-2" />
            )}
          </div>
        )}

        {!finished && (
          <div>
            {refNo && (
              <div className="mb-2">
                <RefNumber value={refNo} />
              </div>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code for TASA staff to scan" width={atBooth ? 140 : 240} height={atBooth ? 140 : 240} className="mx-auto rounded-lg" />
            <p className="mt-2 text-center text-xs text-[var(--tasa-muted)]">
              {refNo ? "Tell TASA staff this number, or show them this code." : "Show this screen to TASA staff."}
              {confirmed && ` If you are more than ${pass.late_minutes} minutes late, your slot may be given to someone else.`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * What is owed for the order, on the pass itself: the amount, the PromptPay QR and the place to
 * attach the slip. It shows at the Payment station, and again after the shoot if anything was added.
 */
function PassPayment({ pass, code, onChange }: { pass: PassView; code: string; onChange: (next: PassView) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sendFor = async (image: string, what: "deposit" | "order") => {
    setBusy(true);
    setError("");
    try {
      onChange(await api<PassView>(`/api/pass/${encodeURIComponent(code)}/slip`, { method: "POST", body: { image, for: what } }));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  // A slot held for them: the deposit keeps it.
  if (pass.deposit_due > 0) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl border-2 border-[var(--tasa-red)] px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[var(--tasa-muted)]">Deposit</p>
          {pass.deposit_reason && (
            <Notice tone="warn" className="mt-2">
              <strong>We could not accept your slip.</strong> {pass.deposit_reason}
            </Notice>
          )}
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <p className="text-lg font-bold text-[var(--tasa-navy)]">To keep your slot</p>
            <p className="text-3xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(pass.deposit_due)}</p>
          </div>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">Pay the deposit by PromptPay, then attach the slip below. Staff check it.</p>
        </div>
        <PromptPayCard amount={pass.deposit_due} settings={pass.promptpay} alt="PromptPay QR code for the deposit" />
        <SlipUploadCard busy={busy} error={error} onSend={(image) => void sendFor(image, "deposit")} />
      </div>
    );
  }
  if (pass.order_slip === "waiting") {
    return <Notice tone="info">Your slip for {baht(pass.slip_amount)} is being checked. This page updates by itself.</Notice>;
  }
  if (pass.owed <= 0) return null;


  return (
    <div className="space-y-3">
      <div className="rounded-2xl border-2 border-[var(--tasa-red)] px-4 py-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[var(--tasa-muted)]">Payment</p>
        {pass.order_slip === "rejected" && (
          <Notice tone="warn" className="mt-2">
            <strong>We could not accept your slip.</strong> {pass.slip_reason}
          </Notice>
        )}
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <p className="text-lg font-bold text-[var(--tasa-navy)]">Still to pay</p>
          <p className="text-3xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(pass.owed)}</p>
        </div>
        <p className="mt-1 text-sm text-[var(--tasa-muted)]">Pay by PromptPay, then attach the slip below. Staff check it.</p>
      </div>
      <PromptPayCard amount={pass.owed} settings={pass.promptpay} alt="PromptPay QR code for your order" />
      <SlipUploadCard busy={busy} error={error} onSend={(image) => void sendFor(image, "order")} />
    </div>
  );
}
