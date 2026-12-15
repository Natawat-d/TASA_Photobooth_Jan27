"use client";

import { useState } from "react";
import { Label, Stepper } from "@/components/form";
import { Card, Eyebrow, Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { MAX_BAGS, bagCounts } from "@/lib/bags";
import { baht } from "@/lib/labels";
import { formatDateTime } from "@/lib/time";
import type { MyView } from "@/lib/view";
import { PromptPayCard, SlipUploadCard } from "./PromptPay";

/**
 * Bag drop-off on the customer's page: ask to leave bags (size M or L), pay by PromptPay and
 * send the slip, then show the number staff give once it is paid. The note that TASA takes no
 * responsibility for damage or loss is ticked before asking, and shown with the number.
 */
export function BagDropOff({ view, onChange }: { view: MyView; onChange: (next: MyView) => void }) {
  const bag = view.bag;
  const [m, setM] = useState(0);
  const [l, setL] = useState(0);
  const [phone, setPhone] = useState(bag?.phone ?? "");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [again, setAgain] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  if (!bag) return null;
  const current = bag.current;

  const call = async (path: string, init: Parameters<typeof api>[1]) => {
    setBusy(true);
    setError("");
    try {
      onChange(await api<MyView>(path, init));
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const ask = async () => {
    if (await call("/api/bag", { method: "POST", body: { m_bags: m, l_bags: l, phone, agree } })) {
      setAsking(false);
      setM(0);
      setL(0);
      setAgree(false);
    }
  };
  const sendSlip = async (image: string) => {
    if (await call("/api/slip", { method: "POST", body: { image, for: "bag" } })) setAgain(false);
  };
  const cancel = async () => {
    if (await call("/api/bag", { method: "DELETE" })) setCancelling(false);
  };

  const shownError = error && (
    <Notice tone="error" className="mt-3">
      {error}
    </Notice>
  );
  const disclaimer = <p className="mt-2 text-xs text-[var(--tasa-muted)]">⚠ {bag.disclaimer}</p>;
  const cancelRow =
    current && current.stage !== "paid" && current.stage !== "held" ? (
      cancelling ? (
        <Notice tone="warn" className="mt-3">
          <p>Cancel this bag drop-off?</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void cancel()} disabled={busy} className={`${btn.primary} flex-1`}>
              Yes, cancel it
            </button>
            <button type="button" onClick={() => setCancelling(false)} disabled={busy} className={btn.ghost}>
              Keep it
            </button>
          </div>
        </Notice>
      ) : (
        <button type="button" onClick={() => setCancelling(true)} disabled={busy} className={`${btn.ghost} mt-3 w-full`}>
          Cancel bag drop-off
        </button>
      )
    ) : null;

  // ── a drop-off in hand ──
  if (current) {
    const what = `${bagCounts(current)} · ${baht(current.total)}`;
    if (current.stage === "paid" || current.stage === "held") {
      return (
        <Card className="border-[var(--tasa-navy)] text-center">
          <Eyebrow>Bag drop-off</Eyebrow>
          <p className="mt-1 whitespace-nowrap text-4xl font-extrabold tabular-nums tracking-wide text-[var(--tasa-navy)]">{current.ref_no}</p>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">{what} · paid ✓</p>
          <p className="mt-2 text-sm">
            {current.stage === "held" ? (
              <>
                Your bags are with us since <strong>{formatDateTime(current.dropped_at)}</strong>. Show this number to get them back.
              </>
            ) : (
              <>Bring your bags to the TASA desk and show this number. Staff put it on your bags.</>
            )}
          </p>
          {disclaimer}
        </Card>
      );
    }
    if (current.stage === "waiting" && !again) {
      return (
        <Card>
          <Eyebrow>Bag drop-off</Eyebrow>
          <p className="mt-1 text-lg font-bold text-[var(--tasa-navy)]">Slip received — being checked</p>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">
            {what}. A TASA member is checking your slip; your bag number shows here when it is accepted. This page updates by itself.
          </p>
          <button type="button" onClick={() => setAgain(true)} className={`${btn.ghost} mt-3 w-full`}>
            Attach a different slip
          </button>
          {cancelRow}
          {shownError}
        </Card>
      );
    }
    // Asked for and not paid yet, or the slip was rejected: pay and send the slip.
    return (
      <>
        <Card className="border-[var(--tasa-red)]">
          <Eyebrow>Bag drop-off</Eyebrow>
          {current.stage === "rejected" && (
            <Notice tone="warn" className="mt-2">
              <strong>We could not accept your slip.</strong> {current.reason}
            </Notice>
          )}
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <p className="text-lg font-bold text-[var(--tasa-navy)]">{bagCounts(current)}</p>
            <p className="text-3xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(current.total)}</p>
          </div>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">
            Pay by PromptPay and attach the slip below (or pay cash at the TASA desk). You get your bag number when staff accept it.
          </p>
          {cancelRow}
          {shownError}
        </Card>
        <PromptPayCard amount={current.total} settings={view.settings} alt="PromptPay QR code for your bag drop-off" />
        <SlipUploadCard inputId="bag-slip" busy={busy} error="" onSend={(image) => void sendSlip(image)} />
      </>
    );
  }

  // ── nothing in hand: offer it ──
  const last = bag.returned[0];
  if (!bag.can_request) {
    return last ? <Notice tone="ok">Your bags ({last.ref_no}) were given back {formatDateTime(last.returned_at)}. Thank you!</Notice> : null;
  }
  const count = m + l;
  const total = m * bag.price_m + l * bag.price_l;
  return (
    <Card>
      <Eyebrow>Bag drop-off</Eyebrow>
      {last && <p className="mt-1 text-xs text-emerald-700">Your bags ({last.ref_no}) were given back {formatDateTime(last.returned_at)} ✓</p>}
      {!asking ? (
        <>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">
            Leave your bags with TASA while you take photos: {baht(bag.price_m)} for a size M bag, {baht(bag.price_l)} for a size L bag.
          </p>
          <button type="button" onClick={() => setAsking(true)} className={`${btn.navy} mt-3 w-full`}>
            Leave bags with us
          </button>
        </>
      ) : (
        <div className="mt-2 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="bag-m" hint={`${baht(bag.price_m)} each`}>
              Size M
            </Label>
            <Stepper id="bag-m" value={m} onChange={setM} max={MAX_BAGS - l} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="bag-l" hint={`${baht(bag.price_l)} each`}>
              Size L
            </Label>
            <Stepper id="bag-l" value={l} onChange={setL} max={MAX_BAGS - m} />
          </div>
          <p className="text-xs text-[var(--tasa-muted)]">Not sure of the size? Staff check it when you bring your bags.</p>
          <div>
            <Label htmlFor="bag-phone" hint="Staff call this number about your bags.">
              Telephone
            </Label>
            <input id="bag-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputClass} mt-1`} autoComplete="tel" />
          </div>
          <label className="flex items-start gap-2 rounded-lg border-2 border-[var(--tasa-red)]/40 bg-[var(--tasa-gold-soft)]/40 p-3 text-sm">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>{bag.disclaimer}</strong> I understand and agree.
            </span>
          </label>
          <div className="flex items-baseline justify-between border-t border-[var(--tasa-cream-deep)] pt-3 font-bold text-[var(--tasa-navy)]">
            <span>
              {count} bag{count === 1 ? "" : "s"}
            </span>
            <span className="tabular-nums">{baht(total)}</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void ask()} disabled={busy || count === 0 || !agree || !phone.trim()} className={`${btn.primary} flex-1`}>
              {busy ? "Saving…" : "Next: pay"}
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy} className={btn.ghost}>
              Not now
            </button>
          </div>
          {shownError}
        </div>
      )}
    </Card>
  );
}
