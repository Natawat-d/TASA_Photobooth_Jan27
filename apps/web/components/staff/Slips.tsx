"use client";

import Link from "next/link";
import { Eyebrow, TimeslotBadge } from "@/components/ui";
import { baht } from "@/lib/labels";
import { SlipDecision, SlipImage } from "./SlipDecision";
import { useStaff } from "./StaffData";

/** Every slip waiting to be checked, oldest slot first. */
export function Slips() {
  const { data } = useStaff();
  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;

  const waiting = data.customers
    .filter((c) => c.status === "slip_submitted" && c.booking)
    .sort((a, b) => `${a.booking!.date} ${a.booking!.time}`.localeCompare(`${b.booking!.date} ${b.booking!.time}`));

  return (
    <>
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Slips to check</h1>
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">
        Check that each slip shows a transfer of <strong>{baht(data.settings.deposit_amount)}</strong>
        {data.settings.promptpay_account_name ? (
          <>
            {" "}
            to <strong>{data.settings.promptpay_account_name}</strong>
          </>
        ) : null}
        . Approving confirms the slot and emails the customer.
      </p>

      {waiting.length === 0 ? (
        <div className="mt-4 rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-10 text-center text-sm text-[var(--tasa-muted)]">
          No slips are waiting. New ones appear here by themselves.
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {waiting.map((c) => (
            <li key={c.booking!.claim_id} className="rounded-2xl border-2 border-[var(--tasa-cream-deep)] bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[var(--tasa-navy)]">{c.name}</h2>
                <TimeslotBadge day={c.booking!.day_label} slot={c.booking!.time_label} />
              </div>
              <p className="mt-0.5 truncate text-sm text-[var(--tasa-muted)]">{[c.program, c.student_id, c.whatsapp].filter(Boolean).join(" • ")}</p>
              <Eyebrow className="mt-3">Payment slip</Eyebrow>
              <SlipImage slipId={c.booking!.slip_id} className="mt-2 max-h-[28rem]" />
              <div className="mt-3">
                <SlipDecision claimId={c.booking!.claim_id} />
              </div>
              <Link href={`/staff?find=${encodeURIComponent(c.id)}`} className="mt-3 inline-block text-xs font-semibold text-[var(--tasa-navy)] underline">
                Open customer
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
