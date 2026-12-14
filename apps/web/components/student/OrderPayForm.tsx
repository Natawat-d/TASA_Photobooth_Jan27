"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Eyebrow, Notice } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import type { MyView } from "@/lib/view";
import { OrderLines } from "./OrderMoney";
import { PromptPayCard, SlipUploadCard } from "./PromptPay";

/** Paying what is still owed for the order staff saved at the booth: PromptPay, then the slip. */
export function OrderPayForm({ view }: { view: MyView }) {
  const router = useRouter();
  const pay = view.payment!;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const upload = async (image: string) => {
    setBusy(true);
    setError("");
    try {
      await api<MyView>("/api/slip", { method: "POST", body: { image, for: "order" } });
      router.push("/me");
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold text-[var(--tasa-navy)]">Pay for your order</h1>

      <div className="mt-4 space-y-3">
        <Card>
          <Eyebrow>Your order</Eyebrow>
          <div className="mt-2">
            <OrderLines view={view} />
          </div>
        </Card>

        {pay.slip === "waiting" && (
          <Notice tone="info">
            Your slip for this order is being checked. Send another one only if the first was wrong or hard to read: it takes the place of the first.
          </Notice>
        )}
        {pay.slip === "rejected" && (
          <Notice tone="warn">
            <strong>Your last slip was not accepted.</strong> {pay.reason}
          </Notice>
        )}

        <PromptPayCard amount={pay.owed} settings={view.settings} alt="PromptPay QR code for your order" />
        <SlipUploadCard busy={busy} error={error} onSend={(image) => void upload(image)} />

        <Link href="/me" className="block text-center text-sm text-[var(--tasa-muted)] underline">
          Back to my booking
        </Link>
      </div>
    </>
  );
}
