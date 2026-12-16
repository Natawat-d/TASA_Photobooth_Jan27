"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice, SlotPanel, btn } from "@/components/ui";
import { ApiError, api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { countdown } from "@/lib/time";
import type { MyView } from "@/lib/view";
import { useServerNow } from "../useServerNow";
import { EarlyBirdNote } from "./EarlyBirdNote";
import { PromptPayCard, SlipUploadCard } from "./PromptPay";
import { Steps } from "./Steps";

/** The page stops offering the upload this long before the hold really ends, so a slip sent at the last second still arrives in time. */
const SAFETY_MS = 15_000;

export function PayForm({ view }: { view: MyView }) {
  const router = useRouter();
  const b = view.booking!;
  const s = view.settings;
  const product = view.product;
  const slotLine = `${b.day_label} · ${b.time_label}`;
  const now = useServerNow(view.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lost, setLost] = useState(false);

  const held = b.status === "held";
  const left = countdown(b.hold_until, now + SAFETY_MS);
  const expired = lost || (held && left.over);

  const upload = async (image: string) => {
    setBusy(true);
    setError("");
    try {
      await api<MyView>("/api/slip", { method: "POST", body: { image } });
      router.push("/me");
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_hold") setLost(true);
      setError(messageOf(e));
      setBusy(false);
    }
  };

  if (expired) {
    return (
      <>
        <Steps current={2} />
        <Notice tone="warn">
          <strong>Your hold on {slotLine} has run out.</strong> The slot went back to everyone. If you already paid, pick a slot again and upload the same slip.
        </Notice>
        <Link href="/book" className={`${btn.primary} mt-4 w-full`}>
          Pick a slot again
        </Link>
      </>
    );
  }

  return (
    <>
      <Steps current={3} />
      <h1 className="text-2xl font-bold text-[var(--tasa-navy)]">{b.full_price ? "Pay to book" : "Pay the deposit"}</h1>

      <div className="mt-4 space-y-3">
        <SlotPanel
          eyebrow={held ? "Held for you" : "Your slot"}
          time={slotLine}
          right={held ? <span className="text-right text-2xl font-bold tabular-nums text-[var(--tasa-gold)]">{left.label}</span> : undefined}
        >
          {b.product_note && <strong className="mr-1">{b.product_note}.</strong>}
          {held ? "Upload your slip before the time runs out." : "You already uploaded a slip. You can replace it below."}
        </SlotPanel>

        <EarlyBirdNote early={view.early_bird} />

        {b.reject_reason && (
          <Notice tone="warn">
            <strong>Your last slip was not accepted.</strong> {b.reject_reason}
          </Notice>
        )}

        <PromptPayCard amount={b.pay_amount} settings={s} alt={b.full_price ? "PromptPay QR code for the full price" : "PromptPay QR code for the deposit"}>
          <p className="mt-2 text-xs text-[var(--tasa-muted)]">
            {b.full_price
              ? `On ${b.day_label} a slot is booked with the full price: the ${baht(product.price)} ${product.id === "studio" ? "package" : product.name.toLowerCase()} and the add-ons you asked for. At the booth you pay only for anything you add.`
              : `The deposit counts toward the ${baht(product.price)} ${product.id === "studio" ? "package" : product.name.toLowerCase()}.`}
          </p>
        </PromptPayCard>

        <SlipUploadCard busy={busy} error={error} onSend={(image) => void upload(image)} />

        <Link href="/me" className="block text-center text-sm text-[var(--tasa-muted)] underline">
          Back to my booking
        </Link>
      </div>
    </>
  );
}
