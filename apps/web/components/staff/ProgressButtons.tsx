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
  // Anyone can be checked in: someone without a paid deposit has no time slot and pays it all here.
  const next = NEXT[c.status];
  const canUndo = only !== "next" && Boolean(c.arrived_at || c.started_at || c.done_at || c.no_show_at);
  const canNoShow = Boolean(next?.action === "arrive" && c.booking);
  const main = compact ? "!px-3 !py-2 !text-xs" : "";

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
      {error && <p className="mt-1 text-xs text-[var(--tasa-red)]">{error}</p>}
    </div>
  );
}
