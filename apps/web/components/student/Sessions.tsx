"use client";

import { useState } from "react";
import { Card, Eyebrow, Notice, StatusPill, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import type { MyView } from "@/lib/view";

/**
 * Every session the customer has, like items in a cart: each with its own time slot, order and
 * payment. Once the latest one is done and paid, they can book another from here.
 */
export function Sessions({ view, onChange }: { view: MyView; onChange: (next: MyView) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const many = view.rounds.length > 1;
  if (!many && !view.can_start_round) return null;

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      onChange(await api<MyView>("/api/session", { method: "POST" }));
      setAsking(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Eyebrow>Your sessions</Eyebrow>
      {many && (
        <ul className="mt-2 divide-y divide-[var(--tasa-cream-deep)] text-sm">
          {view.rounds.map((r) => (
            <li key={r.round} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="flex items-center gap-2 font-semibold text-[var(--tasa-navy)]">
                Session {r.round}
                <StatusPill status={r.status} />
              </span>
              <span className={`tabular-nums ${r.owed > 0 ? "font-semibold text-[var(--tasa-red)]" : r.saved ? "text-emerald-700" : "text-[var(--tasa-muted)]"}`}>
                {!r.saved ? "Order not saved yet" : r.owed > 0 ? `${baht(r.owed)} to pay` : `Paid ${baht(r.paid)} ✓`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {view.can_start_round && !asking && (
        <>
          <p className="mt-2 text-sm text-[var(--tasa-muted)]">Want another shoot, for example later today or with your family? Book another session: it has its own time slot, deposit and payment.</p>
          <button type="button" onClick={() => setAsking(true)} className={`${btn.primary} mt-3 w-full`}>
            Book another session
          </button>
        </>
      )}
      {asking && (
        <Notice tone="warn" className="mt-3">
          <p>
            Book <strong>session {view.rounds.length + 1}</strong>? Next you pick its time and pay its deposit, like the first time. Your earlier sessions stay as they are.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void start()} disabled={busy} className={`${btn.primary} flex-1`}>
              {busy ? "Booking…" : `Yes, book session ${view.rounds.length + 1}`}
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy} className={btn.ghost}>
              Not now
            </button>
          </div>
        </Notice>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-[var(--tasa-red)]">{error}</p>}
    </Card>
  );
}
