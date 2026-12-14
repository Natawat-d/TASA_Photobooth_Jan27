"use client";

import Link from "next/link";
import { useState } from "react";
import { ChoicePicker } from "@/components/booth/ChoicePicker";
import { Notice, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { MAX_PICKS } from "@/lib/choices";
import type { ChoiceView, StaffCustomer } from "@/lib/view";
import { movesOf } from "./MoveButtons";
import { useStaff } from "./StaffData";

/** The props table: staff tick the props and poses a customer wants, then save. */
export function PicksPanel({ customer: c, choices, onClose }: { customer: StaffCustomer; choices: ChoiceView[]; onClose: () => void }) {
  const { data, putCustomer, refresh } = useStaff();
  const [picks, setPicks] = useState(c.pick_ids);
  const [busy, setBusy] = useState(false);
  // At the props station, saving is usually the moment they walk on to the next one.
  const onward = c.place?.kind === "choose" ? movesOf(c, data?.stations ?? []).next : null;
  const [error, setError] = useState("");

  // What is on show, plus anything this customer already has that was hidden since.
  const offered = choices.filter((x) => x.active || c.pick_ids.includes(x.id));

  const save = async (advance = false) => {
    setBusy(true);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: advance ? { picks, advance: true } : { picks } });
      putCustomer(out.customer);
      void refresh(true);
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border-2 border-[var(--tasa-navy)]/20 bg-white p-3">
      {offered.length === 0 ? (
        <p className="text-sm text-[var(--tasa-muted)]">
          No props or poses are set up yet.{" "}
          <Link href="/staff/props" className="font-semibold text-[var(--tasa-navy)] underline">
            Add them under Props
          </Link>
          .
        </p>
      ) : (
        <>
          <ChoicePicker choices={offered} value={picks} onChange={setPicks} max={MAX_PICKS} disabled={busy} />
          <p className="mt-2 text-xs text-[var(--tasa-muted)]">
            {c.picked_at ? "Saving replaces what was chosen before." : "Tick as many as they want. Nothing ticked means no props and no special pose."}
          </p>
        </>
      )}
      {error && (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {offered.length > 0 && onward && (
          <button type="button" onClick={() => void save(true)} disabled={busy} className={`${btn.primary} basis-full text-center`}>
            {busy ? "Saving…" : `Save & send to ${onward} →`}
          </button>
        )}
        {offered.length > 0 && (
          <button type="button" onClick={() => void save()} disabled={busy} className={`${onward ? btn.ghost : `${btn.navy} flex-1`}`}>
            {busy && !onward ? "Saving…" : onward ? "Save only" : picks.length === 0 ? "Save: nothing chosen" : `Save ${picks.length} ${picks.length === 1 ? "choice" : "choices"}`}
          </button>
        )}
        <button type="button" onClick={onClose} disabled={busy} className={btn.ghost}>
          Close
        </button>
      </div>
    </div>
  );
}
