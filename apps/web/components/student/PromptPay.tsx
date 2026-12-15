"use client";

import { useState, type ChangeEvent, type ReactNode } from "react";
import { Card, Eyebrow, Notice, btn } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { dataUrlBytes, shrinkToJpeg } from "@/lib/shrink";
import type { MyView } from "@/lib/view";

/** Step 1 of a payment: the amount, the PromptPay QR and the account name to check. */
export function PromptPayCard({
  amount,
  settings: s,
  alt,
  children,
}: {
  amount: number;
  settings: Pick<MyView["settings"], "promptpay_qr_image" | "promptpay_account_name" | "contact">;
  alt: string;
  children?: ReactNode;
}) {
  return (
    <Card className="text-center">
      <Eyebrow>Step 1 · Pay by PromptPay</Eyebrow>
      <p className="mt-1 text-4xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(amount)}</p>
      {s.promptpay_qr_image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.promptpay_qr_image} alt={alt} className="mx-auto mt-3 w-full max-w-[260px] rounded-xl border-2 border-[var(--tasa-cream-deep)]" />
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
      {children}
    </Card>
  );
}

/** Step 2 of a payment: choose the slip picture, see it, and send it. */
export function SlipUploadCard({ busy, error, onSend, inputId = "slip" }: { busy: boolean; error: string; onSend: (image: string) => void; inputId?: string }) {
  const [image, setImage] = useState("");
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState("");

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setReadError("");
    setReading(true);
    try {
      setImage(await shrinkToJpeg(file));
    } catch (e) {
      setImage("");
      setReadError(messageOf(e));
    } finally {
      setReading(false);
    }
  };

  const shown = readError || error;
  return (
    <Card>
      <Eyebrow>Step 2 · Upload your slip</Eyebrow>
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">A screenshot of the transfer slip from your banking app.</p>
      <label htmlFor={inputId} className={`${btn.ghost} mt-3 w-full`}>
        {reading ? "Reading the picture…" : image ? "Choose a different picture" : "Choose a picture"}
      </label>
      <input id={inputId} type="file" accept="image/*" onChange={(e) => void choose(e)} className="sr-only" />
      {image && (
        <div className="mt-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="The slip you chose" className="mx-auto max-h-80 rounded-lg border-2 border-[var(--tasa-cream-deep)]" />
          <p className="mt-1 text-xs text-[var(--tasa-muted)]">Ready to upload · {Math.round(dataUrlBytes(image) / 1024)} KB</p>
        </div>
      )}
      {shown && (
        <Notice tone="error" className="mt-3">
          {shown}
        </Notice>
      )}
      <button type="button" onClick={() => onSend(image)} disabled={!image || busy || reading} className={`${btn.primary} mt-4 w-full`}>
        {busy ? "Uploading…" : "Send my slip"}
      </button>
    </Card>
  );
}
