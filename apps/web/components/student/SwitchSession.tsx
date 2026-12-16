"use client";

import { useState } from "react";
import { Card, Notice, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import type { MyView } from "@/lib/view";

/**
 * Lets a customer move their booking to the other session (studio <-> outdoor) at the same day
 * and time, before check-in. Shown only while both sessions are on offer.
 */
export function SwitchSession({ view, onChange }: { view: MyView; onChange: (v: MyView) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const b = view.booking;
  const other = b ? view.products.find((p) => p.id !== b.product) : undefined;
  const now = b ? view.products.find((p) => p.id === b.product) : undefined;
  if (!b || !other || !now) return null;

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      onChange(await api<MyView>("/api/book", { method: "PATCH" }));
      setDone(`Your booking is now for the ${other.name.toLowerCase()}, at the same time.`);
      setAsking(false);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      {done && <Notice tone="ok" className="mb-3">{done}</Notice>}
      {error && <Notice tone="error" className="mb-3">{error}</Notice>}
      {asking ? (
        <>
          <p className="text-sm text-[var(--tasa-navy)]">
            Move your booking to the <strong>{other.name.toLowerCase()}</strong> ({baht(other.price)}), same day and time:{" "}
            <strong>
              {b.day_label} · {b.time_label}
            </strong>
            ? What you have paid stays with your booking; the rest is paid at the booth.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void go()} disabled={busy} className={`${btn.primary} flex-1`}>
              {busy ? "Switching…" : `Yes, switch to ${other.short.toLowerCase()}`}
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy} className={`${btn.ghost} flex-1`}>
              Keep {now.short.toLowerCase()}
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAsking(true);
            setDone("");
            setError("");
          }}
          className={`${btn.ghost} w-full`}
        >
          Switch to the {other.name.toLowerCase()} ({baht(other.price)})
        </button>
      )}
    </Card>
  );
}
