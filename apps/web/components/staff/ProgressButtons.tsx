"use client";

import { useState } from "react";
import { btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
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

/** What has to happen before this person can be checked in. */
function unpaidLine(c: StaffCustomer, compact: boolean): string {
  if (c.status === "slip_submitted") return compact ? "Check the slip first" : "Not checked in yet: check their slip first.";
  if (compact) return "No deposit";
  return c.booking
    ? "No deposit, so they cannot be checked in. If they pay you now, press “The deposit is paid”."
    : "No deposit, so they cannot be checked in. If they pay you now, press “Give a slot” and tick that the deposit is paid.";
}

/**
 * The booth-day buttons: Arrived → Start shoot → Done, with No-show and Undo. With `only="next"`
 * Undo is left out: on the stations board it sits in the customer's sheet, away from "Back".
 */
export function ProgressButtons({ customer: c, compact = false, only }: { customer: StaffCustomer; compact?: boolean; only?: "next" }) {
  const { putCustomer, refresh } = useStaff();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const act = async (action: ProgressAction) => {
    setBusy(action);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { progress: { action } } });
      putCustomer(out.customer);
      void refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  if (c.status === "cancelled") return null;
  const step = NEXT[c.status];
  // Nobody who registered online is checked in without a deposit. The server refuses it too.
  const next = c.needs_deposit ? undefined : step;
  const canUndo = only !== "next" && Boolean(c.arrived_at || c.started_at || c.done_at || c.no_show_at);
  const canNoShow = Boolean(step?.action === "arrive" && c.booking);
  const main = compact ? "!px-3 !py-2 !text-xs" : "";

  return (
    <div>
      {step && c.needs_deposit && <p className={`mb-1.5 font-semibold text-[var(--tasa-red)] ${compact ? "text-xs" : "text-sm"}`}>{unpaidLine(c, compact)}</p>}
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
      {error && <p className="mt-1 text-xs text-[var(--tasa-red)]">{error}</p>}
    </div>
  );
}
