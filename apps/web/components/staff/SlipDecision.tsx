"use client";

import { useState } from "react";
import { Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

/** What the server says happened to the customer's email. */
export type MailResult = { sent: boolean; dry_run: boolean; to: string; error: string };
export type ClaimReply = { ok: boolean; email: MailResult | null };

/** A decision on a slip that has been saved, and how the email about it went. */
export type DecisionOutcome = { claimId: string; action: "approve" | "reject"; email: MailResult | null };

export const DECISION_LINE = {
  approve: "Confirmed.",
  reject: "Rejected. The slot stays held so they can upload again.",
} as const;

/** How the email went, in words, and the colour to say it in: red when the customer was not told. */
export function mailLine(mail: MailResult | null): { tone: "ok" | "warn" | "error"; text: string } {
  if (!mail) return { tone: "ok", text: "" };
  if (mail.sent) return { tone: "ok", text: `Email sent to ${mail.to}.` };
  if (mail.dry_run) {
    return { tone: "warn", text: `Email not sent: the site is in email test mode.${mail.to ? ` It would have gone to ${mail.to}.` : ""}` };
  }
  return { tone: "error", text: mail.error || "The email could not be sent. Please tell the customer yourself." };
}

const REASONS = ["The amount is not the deposit amount.", "The slip cannot be read.", "This is not a payment slip.", "The payment went to a different account."];

/**
 * Approve or reject the slip on one booking. `onDecided` is told what happened as soon as the
 * server answers: after the refresh the booking no longer has a slip waiting, so this component
 * and the result it shows are usually gone from the screen.
 */
export function SlipDecision({
  claimId,
  onDone,
  onDecided,
}: {
  claimId: string;
  onDone?: () => void;
  onDecided?: (outcome: DecisionOutcome) => void;
}) {
  const { refresh } = useStaff();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);

  const decide = async (action: "approve" | "reject") => {
    setBusy(action);
    setError("");
    try {
      const out = await api<ClaimReply>(`/api/staff/claims/${encodeURIComponent(claimId)}`, {
        method: "POST",
        body: action === "approve" ? { action } : { action, reason },
      });
      const mail = mailLine(out.email);
      setResult({ tone: mail.tone, text: `${DECISION_LINE[action]} ${mail.text}`.trim() });
      setRejecting(false);
      onDecided?.({ claimId, action, email: out.email });
      await refresh(true);
      onDone?.();
    } catch (e) {
      setError(messageOf(e));
      void refresh(true);
    } finally {
      setBusy("");
    }
  };

  if (result) return <Notice tone={result.tone}>{result.text}</Notice>;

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
export function SlipImage({ slipId, className = "", alt = "Payment slip" }: { slipId: string; className?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  const src = `/api/staff/slips/${encodeURIComponent(slipId)}`;
  if (failed) return <Notice tone="error">The picture could not be loaded.</Notice>;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block" title="Open the picture full size">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`mx-auto rounded-lg border-2 border-[var(--tasa-cream-deep)] bg-white ${className}`} />
    </a>
  );
}

const ORDER_REASONS = ["The amount is not the amount owed.", "The slip cannot be read.", "This is not a payment slip.", "The payment went to a different account."];

export const ORDER_DECISION_LINE = {
  approve: "Payment for the order accepted.",
  reject: "Slip for the order rejected. They see the reason on their booking page.",
} as const;

/**
 * Approve or reject the customer's slip for the rest of the order. No email is sent: the
 * customer sees the result on their booking page and their pass. `slipId` is the slip on
 * screen, so a slip sent after it is never approved by mistake.
 */
export function OrderSlipDecision({ customerId, slipId, onDecided }: { customerId: string; slipId: string; onDecided?: (action: "approve" | "reject") => void }) {
  const { putCustomer, refresh } = useStaff();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const decide = async (action: "approve" | "reject") => {
    setBusy(action);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(customerId)}`, {
        method: "PATCH",
        body: { order_slip: action === "approve" ? { action, slip_id: slipId } : { action, slip_id: slipId, reason } },
      });
      onDecided?.(action);
      putCustomer(out.customer);
      void refresh(true);
    } catch (e) {
      setError(messageOf(e));
      void refresh(true);
    } finally {
      setBusy("");
    }
  };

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
            {busy === "approve" ? "Saving…" : "✓ Approve"}
          </button>
          <button type="button" onClick={() => setRejecting(true)} disabled={Boolean(busy)} className={`${btn.ghost} flex-1`}>
            Reject…
          </button>
        </div>
      ) : (
        <div className="rounded-xl border-2 border-[var(--tasa-red)]/30 bg-white p-3">
          <label htmlFor={`order-reason-${customerId}`} className="text-sm font-semibold text-[var(--tasa-navy)]">
            Why is the slip rejected? The customer sees this.
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ORDER_REASONS.map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className={btn.small}>
                {r}
              </button>
            ))}
          </div>
          <textarea id={`order-reason-${customerId}`} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputClass} mt-2`} />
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
