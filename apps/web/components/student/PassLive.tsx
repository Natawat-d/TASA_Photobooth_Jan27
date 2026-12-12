"use client";

import { useEffect, useState } from "react";
import { Notice, SlotPanel, StatusPill } from "@/components/ui";
import { api } from "@/lib/api";
import type { PassView } from "@/lib/view";

const POLL_MS = 20_000;

const LINE: Partial<Record<PassView["status"], string>> = {
  registered: "No slot booked yet.",
  slot_held: "Deposit not paid yet — this slot is not confirmed.",
  slip_submitted: "Slip being checked — this slot is not confirmed yet.",
  slip_rejected: "Slip rejected — this slot is not confirmed.",
  arrived: "Checked in. We will call you shortly.",
  shooting: "Shoot in progress.",
  done: "All done. Thank you for coming!",
  no_show: "Marked as not arrived.",
  cancelled: "This booking was cancelled.",
};

export function PassLive({ code, initial, qr }: { code: string; initial: PassView; qr: string }) {
  const [pass, setPass] = useState(initial);

  useEffect(() => {
    const poll = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        setPass(await api<PassView>(`/api/pass/${encodeURIComponent(code)}`));
      } catch {
        // keep showing the last known state
      }
    }, POLL_MS);
    return () => clearInterval(poll);
  }, [code]);

  const confirmed = pass.status === "confirmed";
  return (
    <div className="mx-auto max-w-sm overflow-hidden rounded-3xl border-2 border-[var(--tasa-navy)] bg-white shadow-lg">
      <div className="bg-[var(--tasa-navy)] px-5 py-4 text-center text-white">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[var(--tasa-gold)]">{pass.event_name} · Booth pass</p>
        <p className="mt-1 text-2xl font-bold">{pass.name}</p>
        <div className="mt-2">
          <StatusPill status={pass.status} />
        </div>
      </div>
      <div className="space-y-3 px-5 py-5">
        {pass.booking && <SlotPanel eyebrow={confirmed ? "Your slot" : "Slot"} time={`${pass.booking.day_label} · ${pass.booking.time_label}`} />}
        {LINE[pass.status] && <Notice tone={pass.status === "done" || pass.status === "arrived" || pass.status === "shooting" ? "ok" : "warn"}>{LINE[pass.status]}</Notice>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR code for TASA staff to scan" width={240} height={240} className="mx-auto rounded-lg" />
        <p className="text-center text-xs text-[var(--tasa-muted)]">
          Show this screen to TASA staff.
          {confirmed && ` If you are more than ${pass.late_minutes} minutes late, your slot may be given to someone else.`}
        </p>
      </div>
    </div>
  );
}
