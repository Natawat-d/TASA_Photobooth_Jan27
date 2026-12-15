"use client";

import { useState } from "react";
import { Notice, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { owedOf } from "@/lib/orderPay";
import { productInfo, type Product } from "@/lib/products";
import type { ProgressAction } from "@/lib/service";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

const NEXT: Partial<Record<StaffCustomer["status"], { action: ProgressAction; label: string }>> = {
  registered: { action: "arrive", label: "Arrived" },
  slot_held: { action: "arrive", label: "Arrived" },
  slip_submitted: { action: "arrive", label: "Arrived" },
  slip_rejected: { action: "arrive", label: "Arrived" },
  confirmed: { action: "arrive", label: "Arrived" },
  arrived: { action: "start", label: "Start shoot" },
  shooting: { action: "done", label: "Done" },
};

/**
 * The booth-day buttons: Arrived → Start shoot → Done, with No-show and Undo. With `only="next"`
 * Undo is left out: on the stations board it sits in the customer's sheet, away from "Back".
 */
export function ProgressButtons({ customer: c, compact = false, only }: { customer: StaffCustomer; compact?: boolean; only?: "next" }) {
  const { data, putCustomer, refresh } = useStaff();
  /** The kind of the next session staff start: studio (indoor) or outdoor. */
  const [kind, setKind] = useState<Product>("studio");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState<"" | "reset" | "round">("");

  const act = async (action: ProgressAction) => {
    setBusy(action);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { progress: { action } } });
      putCustomer(out.customer);
      setAsking("");
      void refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  const startNextRound = async () => {
    setBusy("round");
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer; previous: StaffCustomer | null }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, {
        method: "PATCH",
        body: { next_round: true, product: kind },
      });
      if (out.previous) putCustomer(out.previous);
      putCustomer(out.customer);
      setAsking("");
      void refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  if (c.status === "cancelled") return null;
  // Anyone can be checked in: someone without a paid deposit has no time slot and pays it all here.
  const next = NEXT[c.status];
  const canUndo = only !== "next" && Boolean(c.arrived_at || c.started_at || c.done_at || c.no_show_at);
  const canNoShow = Boolean(next?.action === "arrive" && c.booking);
  const main = compact ? "!px-3 !py-2 !text-xs" : "";
  // The two bigger steps are only on the full card and the station window, never in a list row.
  const canReset = !compact && only !== "next" && Boolean(c.arrived_at || c.started_at || c.done_at || c.no_show_at);
  const canRound = !compact && only !== "next" && c.status === "done" && !c.has_next_round;
  const settled = Boolean(c.order_saved_at) && owedOf(c) === 0 && c.pay_status !== "waiting";
  const name = c.name || "this customer";

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {next && (
          <button type="button" onClick={() => void act(next.action)} disabled={Boolean(busy)} className={`${btn.navy} ${main} ${compact ? "" : "flex-1"}`}>
            {busy === next.action ? "Saving…" : next.label}
          </button>
        )}
        {canNoShow && (
          <button type="button" onClick={() => void act("no_show")} disabled={Boolean(busy)} className={`${btn.ghost} ${main}`}>
            No-show
          </button>
        )}
        {canUndo && (
          <button type="button" onClick={() => void act("undo")} disabled={Boolean(busy)} className={`${btn.ghost} ${main}`}>
            {busy === "undo" ? "Undoing…" : "Undo"}
          </button>
        )}
      </div>
      {(canReset || canRound) && asking === "" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {canRound && (
            <button type="button" onClick={() => setAsking("round")} disabled={Boolean(busy) || !settled} className={`${btn.navy} flex-1`}>
              New session…
            </button>
          )}
          {canReset && (
            <button type="button" onClick={() => setAsking("reset")} disabled={Boolean(busy)} className={btn.ghost}>
              Reset status…
            </button>
          )}
        </div>
      )}
      {canRound && !settled && asking === "" && (
        <p className="mt-1 text-xs text-[var(--tasa-muted)]">
          For another session, session {c.round} must be paid first: save its order, then approve their slip or take the money.
        </p>
      )}
      {!compact && c.status === "done" && c.has_next_round && (
        <p className="mt-2 text-xs text-[var(--tasa-muted)]">{name} already has session {c.round + 1}: that is the card under this one.</p>
      )}
      {asking === "reset" && (
        <Notice tone="warn" className="mt-2">
          <p>
            Put {name} back to <strong>not checked in</strong>? Their check-in, shoot, station, order and cash paid are cleared at once, so
            this session is paid again. A slip they attached stays, with what it paid. Their queue number stays, and the reset goes in the Log tab.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void act("reset")} disabled={Boolean(busy)} className={`${btn.primary} flex-1`}>
              {busy === "reset" ? "Resetting…" : "Yes, reset"}
            </button>
            <button type="button" onClick={() => setAsking("")} disabled={Boolean(busy)} className={btn.ghost}>
              Keep
            </button>
          </div>
        </Notice>
      )}
      {asking === "round" && (
        <Notice tone="warn" className="mt-2">
          <p>
            Start <strong>session {c.round + 1}</strong> for {name}? They are checked in now with a new queue number and a new order at the
            price of the session you choose, paid on its own. Session {c.round} stays as it is.
          </p>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Which session">
            {(["studio", "outdoor"] as const).map((p) => {
              const info = data ? productInfo(data.settings, p) : null;
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={kind === p}
                  onClick={() => setKind(p)}
                  className={`${kind === p ? btn.navy : btn.ghost} flex-1`}
                >
                  {p === "studio" ? "Studio (indoor)" : "Outdoor"}
                  {info ? ` · ${info.price.toLocaleString("en-US")} ฿` : ""}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void startNextRound()} disabled={Boolean(busy)} className={`${btn.primary} flex-1`}>
              {busy === "round" ? "Starting…" : `Yes, start session ${c.round + 1}`}
            </button>
            <button type="button" onClick={() => setAsking("")} disabled={Boolean(busy)} className={btn.ghost}>
              Not now
            </button>
          </div>
        </Notice>
      )}
      {error && <p className="mt-1 text-xs text-[var(--tasa-red)]">{error}</p>}
    </div>
  );
}
