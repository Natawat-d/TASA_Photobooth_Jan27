"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { Card, Eyebrow, Notice, SlotPanel, btn } from "@/components/ui";
import { ApiError, api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { dataUrlBytes, shrinkToJpeg } from "@/lib/shrink";
import { countdown } from "@/lib/time";
import type { MyView } from "@/lib/view";
import { useServerNow } from "../useServerNow";
import { EarlyBirdNote } from "./EarlyBirdNote";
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
  const [image, setImage] = useState("");
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lost, setLost] = useState(false);

  const held = b.status === "held";
  const left = countdown(b.hold_until, now + SAFETY_MS);
  const expired = lost || (held && left.over);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setReading(true);
    try {
      setImage(await shrinkToJpeg(file));
    } catch (e) {
      setImage("");
      setError(messageOf(e));
    } finally {
      setReading(false);
    }
  };

  const upload = async () => {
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
      <h1 className="text-2xl font-bold text-[var(--tasa-navy)]">Pay the deposit</h1>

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

        <Card className="text-center">
          <Eyebrow>Step 1 · Pay by PromptPay</Eyebrow>
          <p className="mt-1 text-4xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(product.deposit)}</p>
          {s.promptpay_qr_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.promptpay_qr_image} alt="PromptPay QR code for the deposit" className="mx-auto mt-3 w-full max-w-[260px] rounded-xl border-2 border-[var(--tasa-cream-deep)]" />
          ) : (
            <Notice tone="warn" className="mt-3 text-left">
              The PromptPay QR is not on the site yet.{s.contact ? ` Please ask TASA for it: ${s.contact}` : " Please ask the TASA team for it."}
            </Notice>
          )}
          {s.promptpay_account_name && (
            <p className="mt-2 text-sm text-[var(--tasa-muted)]">
              Check the account name before you pay: <strong className="text-[var(--tasa-ink)]">{s.promptpay_account_name}</strong>
            </p>
          )}
          <p className="mt-2 text-xs text-[var(--tasa-muted)]">The deposit counts toward the {baht(product.price)} {product.id === "studio" ? "package" : product.name.toLowerCase()}.</p>
        </Card>

        <Card>
          <Eyebrow>Step 2 · Upload your slip</Eyebrow>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">A screenshot of the transfer slip from your banking app.</p>
          <label htmlFor="slip" className={`${btn.ghost} mt-3 w-full`}>
            {reading ? "Reading the picture…" : image ? "Choose a different picture" : "Choose a picture"}
          </label>
          <input id="slip" type="file" accept="image/*" onChange={(e) => void choose(e)} className="sr-only" />
          {image && (
            <div className="mt-3 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="The slip you chose" className="mx-auto max-h-80 rounded-lg border-2 border-[var(--tasa-cream-deep)]" />
              <p className="mt-1 text-xs text-[var(--tasa-muted)]">Ready to upload · {Math.round(dataUrlBytes(image) / 1024)} KB</p>
            </div>
          )}
          {error && (
            <Notice tone="error" className="mt-3">
              {error}
            </Notice>
          )}
          <button type="button" onClick={() => void upload()} disabled={!image || busy || reading} className={`${btn.primary} mt-4 w-full`}>
            {busy ? "Uploading…" : "Send my slip"}
          </button>
        </Card>

        <Link href="/me" className="block text-center text-sm text-[var(--tasa-muted)] underline">
          Back to my booking
        </Link>
      </div>
    </>
  );
}
