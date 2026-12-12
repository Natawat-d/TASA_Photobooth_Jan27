"use client";

import { useState } from "react";
import { Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { useStaff } from "./StaffData";

type Outcome = { ok: boolean; email: { sent: boolean; dry_run: boolean; to: string; error: string } | null };

const REASONS = ["The amount is not the deposit amount.", "The slip cannot be read.", "This is not a payment slip.", "The payment went to a different account."];

/** Approve or reject the slip on one booking. */
export function SlipDecision({ claimId, onDone }: { claimId: string; onDone?: () => void }) {
  const { refresh } = useStaff();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  const decide = async (action: "approve" | "reject") => {
    setBusy(action);
    setError("");
    try {
      const out = await api<Outcome>(`/api/staff/claims/${encodeURIComponent(claimId)}`, {
        method: "POST",
        body: action === "approve" ? { action } : { action, reason },
      });
      const mail = out.email;
      const mailLine = !mail
        ? ""
        : mail.sent
          ? ` Email sent to ${mail.to}.`
          : mail.dry_run
            ? ` Email not sent (test mode) — it would go to ${mail.to}.`
            : ` ${mail.error}`;
      setResult(`${action === "approve" ? "Confirmed." : "Rejected. The slot stays held so they can upload again."}${mailLine}`);
      setRejecting(false);
      await refresh(true);
      onDone?.();
    } catch (e) {
      setError(messageOf(e));
      void refresh(true);
    } finally {
      setBusy("");
    }
  };

  if (result) return <Notice tone="ok">{result}</Notice>;

  return (
    <div>
      {error && (
        <Notice tone="error" className="mb-2">
          {error}
        </Notice>
      )}
      {!rejecting ? (
        <div className="flex gap-2">
          <button type="button" onClick={() => void decide("approve")} disabled={Boolean(busy)} className={`${btn.navy} flex-1 !bg-emerald-600 enabled:hover:!bg-emerald-700`}>
            {busy === "approve" ? "Confirming…" : "✓ Approve"}
          </button>
          <button type="button" onClick={() => setRejecting(true)} disabled={Boolean(busy)} className={`${btn.ghost} flex-1`}>
            Reject…
          </button>
        </div>
      ) : (
        <div className="rounded-xl border-2 border-[var(--tasa-red)]/30 bg-white p-3">
          <label htmlFor={`reason-${claimId}`} className="text-sm font-semibold text-[var(--tasa-navy)]">
            Why is the slip rejected? The customer sees this.
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {REASONS.map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className={btn.small}>
                {r}
              </button>
            ))}
          </div>
          <textarea id={`reason-${claimId}`} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputClass} mt-2`} />
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void decide("reject")} disabled={Boolean(busy) || !reason.trim()} className={`${btn.primary} flex-1`}>
              {busy === "reject" ? "Rejecting…" : "Reject slip"}
            </button>
            <button type="button" onClick={() => setRejecting(false)} disabled={Boolean(busy)} className={btn.ghost}>
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The slip picture, read back out of the sheet. Tap to open it full size. */
export function SlipImage({ slipId, className = "" }: { slipId: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const src = `/api/staff/slips/${encodeURIComponent(slipId)}`;
  if (failed) return <Notice tone="error">The slip picture could not be loaded.</Notice>;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block" title="Open the slip full size">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Payment slip" loading="lazy" onError={() => setFailed(true)} className={`mx-auto rounded-lg border-2 border-[var(--tasa-cream-deep)] bg-white ${className}`} />
    </a>
  );
}
