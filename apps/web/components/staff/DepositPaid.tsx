"use client";

import { useState } from "react";
import { Notice, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import type { ClaimReply, DecisionOutcome } from "./SlipDecision";
import { useStaff } from "./StaffData";

/**
 * For a held slot whose deposit reached TASA without a slip on the site (cash at the desk, a
 * transfer staff have seen): confirms that same slot, which gives the reference number and
 * sends the confirmation email, as approving a slip does.
 */
export function DepositPaid({ claimId, name, onDecided }: { claimId: string; name: string; onDecided: (outcome: DecisionOutcome) => void }) {
  const { refresh } = useStaff();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      const out = await api<ClaimReply>(`/api/staff/claims/${encodeURIComponent(claimId)}`, { method: "POST", body: { action: "approve" } });
      onDecided({ claimId, action: "approve", email: out.email });
      setAsking(false);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
      void refresh(true);
    }
  };

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${btn.ghost} mt-3 w-full`}>
        The deposit is paid…
      </button>
    );
  }
  return (
    <Notice tone="warn" className="mt-3">
      <p>Have you seen {name || "this customer"}&rsquo;s deposit? This confirms the slot, gives them a reference number and sends the confirmation email.</p>
      {error && <p className="mt-1 font-semibold text-[var(--tasa-red)]">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => void confirm()} disabled={busy} className={`${btn.primary} flex-1`}>
          {busy ? "Confirming…" : "Yes, confirm the slot"}
        </button>
        <button type="button" onClick={() => setAsking(false)} disabled={busy} className={btn.ghost}>
          Not yet
        </button>
      </div>
    </Notice>
  );
}
