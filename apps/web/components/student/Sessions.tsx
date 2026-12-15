"use client";

import { useState } from "react";
import { Card, Eyebrow, Notice, StatusPill, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import type { Product } from "@/lib/products";
import type { MyView } from "@/lib/view";

/**
 * Every session the customer has, like items in a cart: each with its own time slot, order and
 * payment. Once the latest one is done and paid, they can book another from here.
 */
export function Sessions({ view, onChange }: { view: MyView; onChange: (next: MyView) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  // The kind of the next session: the studio (indoor) or outdoor. Asked only when both are on offer.
  const [kind, setKind] = useState<Product | "">(view.products.length === 1 ? view.products[0].id : "");
  const many = view.rounds.length > 1;
  if (!many && !view.can_start_round) return null;

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      onChange(await api<MyView>("/api/session", { method: "POST", body: { product: kind || "studio" } }));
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
          {view.products.length > 1 && (
            <fieldset className="mt-3">
              <legend className="text-sm font-semibold text-[var(--tasa-navy)]">Which session?</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {view.products.map((p) => {
                  const on = kind === p.id;
                  return (
                    <label
                      key={p.id}
                      className={`flex cursor-pointer flex-col rounded-lg border-2 bg-white p-3 text-sm transition ${on ? "border-[var(--tasa-navy)] ring-2 ring-[var(--tasa-navy)]/20" : "border-[var(--tasa-cream-deep)] hover:border-[var(--tasa-navy)]/50"}`}
                    >
                      <span className="flex items-center gap-2 font-bold text-[var(--tasa-navy)]">
                        <input type="radio" name="session-kind" value={p.id} checked={on} onChange={() => setKind(p.id)} className="h-4 w-4" />
                        {p.id === "studio" ? "Studio (indoor)" : "Outdoor"}
                      </span>
                      <span className="mt-1 text-[var(--tasa-muted)]">
                        {baht(p.price)} · deposit {baht(p.deposit)}
                      </span>
                      {p.description && <span className="mt-1 text-xs text-[var(--tasa-muted)]">{p.description}</span>}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void start()} disabled={busy || !kind} className={`${btn.primary} flex-1`}>
              {busy ? "Booking…" : !kind ? "Choose a session first" : `Yes, book session ${view.rounds.length + 1}`}
            </button>
            <button type="button" onClick={() => { setAsking(false); setKind(view.products.length === 1 ? view.products[0].id : ""); }} disabled={busy} className={btn.ghost}>
              Not now
            </button>
          </div>
        </Notice>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-[var(--tasa-red)]">{error}</p>}
    </Card>
  );
}
