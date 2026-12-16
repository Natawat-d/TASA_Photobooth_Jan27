"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Eyebrow, Notice, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { PRODUCT_NAME, studentSessionChoice, type Product } from "@/lib/products";
import type { MyView, SlotProduct, SlotsView } from "@/lib/view";
import { Steps } from "./Steps";

const REFRESH_MS = 20_000;

export function SlotPicker({ initial, view }: { initial: SlotsView; view: MyView }) {
  const router = useRouter();
  const [slots, setSlots] = useState(initial);
  const mine = view.booking;
  /** The day a product's grid opens on: the day of their own booking, else the first with a free slot. */
  const firstDay = (p: SlotProduct | undefined) =>
    (mine && mine.product === p?.id ? mine.date : undefined) ?? p?.days.find((d) => d.slots.some((x) => x.state === "free"))?.date ?? p?.days[0]?.date ?? "";
  // Opens on the product of the slot they already have, else the first one on offer.
  // A session started as outdoor (or studio) opens on that kind; it can still be changed here.
  const [productId, setProductId] = useState<Product>(
    () => initial.products.find((p) => p.id === mine?.product)?.id ?? initial.products.find((p) => p.id === view.product.id)?.id ?? initial.products[0]?.id ?? "studio",
  );
  const [day, setDay] = useState(() => firstDay(initial.products.find((p) => p.id === productId)));
  const [picked, setPicked] = useState<{ product: Product; date: string; time: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s = view.settings;

  const reload = useCallback(async () => {
    try {
      setSlots(await api<SlotsView>("/api/slots"));
    } catch {
      // keep the grid we have
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  // The session they chose, while students can book it. If it stopped being on offer while
  // this page was open, the page shows another one and says so.
  const shown = studentSessionChoice(
    productId,
    slots.products.map((p) => p.id),
  );
  const product = slots.products.find((p) => p.id === shown.product);
  const days = product?.days ?? [];
  const current = days.find((d) => d.date === day) ?? days[0];
  // If someone took the slot while it was selected, drop the selection.
  const stillFree =
    picked &&
    slots.products.find((p) => p.id === picked.product)?.days.find((d) => d.date === picked.date)?.slots.find((x) => x.time === picked.time)?.state === "free";

  const choose = (id: Product) => {
    setProductId(id);
    setDay(firstDay(slots.products.find((p) => p.id === id)));
    setPicked(null);
  };

  const book = async () => {
    if (!picked) return;
    setBusy(true);
    setError("");
    try {
      await api<MyView>("/api/book", { method: "POST", body: { product: picked.product, date: picked.date, time: picked.time } });
      router.push("/pay");
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setPicked(null);
      setBusy(false);
      void reload();
    }
  };

  if (!product || !current) {
    return (
      <>
        <Steps current={2} />
        <Notice tone="warn">No time slots are open yet. Please check back soon.</Notice>
      </>
    );
  }

  return (
    <div className="pb-28">
      <Steps current={2} />
      <h1 className="text-2xl font-bold text-[var(--tasa-navy)]">Pick your time slot</h1>
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">
        {current?.full_price
          ? `On ${current.label} a slot is booked with the full price: the session and the add-ons you asked for, paid by slip. The slot is held for ${s.hold_minutes} minutes while you pay.`
          : `The slot is held for ${s.hold_minutes} minutes while you pay the ${baht(product.deposit)} deposit.`}{" "}
        If you do not pay, it goes back to everyone.
      </p>

      {slots.products.length > 1 && (
        <div role="radiogroup" aria-label="Session" className="mt-4 grid gap-2 sm:grid-cols-2">
          {slots.products.map((p) => {
            const active = p.id === product.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => choose(p.id)}
                className={`rounded-xl border-2 px-4 py-3 text-left transition ${active ? "border-[var(--tasa-red)] bg-white shadow-sm" : "border-[var(--tasa-cream-deep)] bg-white/60 hover:border-[var(--tasa-navy)]/40"}`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-base font-bold text-[var(--tasa-navy)]">{p.name}</span>
                  <span className="whitespace-nowrap text-lg font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(p.price)}</span>
                </span>
                {p.description && <span className="mt-0.5 block text-xs text-[var(--tasa-muted)]">{p.description}</span>}
                <span className={`mt-1 block text-[10px] font-bold uppercase tracking-wider ${active ? "text-[var(--tasa-red)]" : "text-[var(--tasa-muted)]"}`}>
                  {active ? "✓ Chosen" : "Choose"} · {current?.full_price ? "full price to book" : `deposit ${baht(p.deposit)}`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {shown.switched && (
        <Notice tone="warn" className="mt-3">
          The {PRODUCT_NAME[productId].toLowerCase()} cannot be booked now. The times below are for the {product.name.toLowerCase()}.
        </Notice>
      )}
      {mine && (
        <Notice tone="info" className="mt-3">
          You have{" "}
          <strong>
            {mine.day_label} · {mine.time_label}
            {mine.product_note ? ` · ${mine.product_note}` : ""}
          </strong>
          . Picking another slot gives this one up.{" "}
          <Link href="/me" className="underline">
            Keep it
          </Link>
        </Notice>
      )}
      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}

      <div role="tablist" aria-label="Booth days" className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {days.map((d) => {
          const free = d.slots.filter((x) => x.state === "free").length;
          const active = d.date === current.date;
          return (
            <button
              key={d.date}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setDay(d.date)}
              className={`shrink-0 rounded-xl border-2 px-4 py-2 text-left transition ${active ? "border-[var(--tasa-navy)] bg-[var(--tasa-navy)] text-white" : "border-[var(--tasa-cream-deep)] bg-white text-[var(--tasa-navy)] hover:border-[var(--tasa-navy)]/40"}`}
            >
              <span className="block text-sm font-bold">{d.label}</span>
              <span className={`text-[11px] ${active ? "text-[var(--tasa-gold)]" : "text-[var(--tasa-muted)]"}`}>
                {free === 0 ? "Full" : `${free} free`}
                {d.full_price ? " · full price" : ""}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {current.slots.map((slot) => {
          const selected = picked?.product === product.id && picked.date === current.date && picked.time === slot.time;
          const base = "rounded-lg border-2 px-2 py-3 text-center text-sm font-semibold tabular-nums transition";
          if (slot.state === "mine") {
            return (
              <div key={slot.time} className={`${base} border-[var(--tasa-gold)] bg-[var(--tasa-gold-soft)] text-[var(--tasa-navy)]`}>
                {slot.label}
                <span className="block text-[10px] font-bold uppercase tracking-wider">Yours</span>
              </div>
            );
          }
          if (slot.state !== "free") {
            return (
              <div key={slot.time} aria-disabled className={`${base} border-transparent bg-[var(--tasa-cream-deep)]/60 text-[var(--tasa-muted)]/60`}>
                <span className="line-through">{slot.label}</span>
                <span className="block text-[10px] font-bold uppercase tracking-wider">{slot.state === "taken" ? "Taken" : "Closed"}</span>
              </div>
            );
          }
          return (
            <button
              key={slot.time}
              type="button"
              aria-pressed={selected}
              onClick={() => setPicked({ product: product.id, date: current.date, time: slot.time, label: `${current.label} · ${slot.label}` })}
              className={`${base} ${selected ? "border-[var(--tasa-red)] bg-[var(--tasa-red)] text-white" : "border-[var(--tasa-navy)]/20 bg-white text-[var(--tasa-navy)] hover:border-[var(--tasa-navy)]"}`}
            >
              {slot.label}
              <span className={`block text-[10px] font-bold uppercase tracking-wider ${selected ? "text-white/80" : "text-emerald-700"}`}>{selected ? "Selected" : "Free"}</span>
            </button>
          );
        })}
      </div>

      {picked && (
        <div className="fixed inset-x-0 bottom-0 border-t-4 border-[var(--tasa-gold)] bg-[var(--tasa-navy)] px-4 py-3 text-white shadow-2xl">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="min-w-0">
              <Eyebrow className="!text-[var(--tasa-gold)]">
                {stillFree ? "Selected" : "Just taken"}
                {/* The session goes on this short line: beside the time it would be cut off on a phone. */}
                {slots.products.length > 1 ? ` · ${slots.products.find((p) => p.id === picked.product)?.name ?? ""}` : ""}
              </Eyebrow>
              <p className="truncate text-lg font-bold tabular-nums">{picked.label}</p>
            </div>
            <button type="button" onClick={() => void book()} disabled={busy || !stillFree} className={btn.primary}>
              {busy ? "Holding…" : stillFree ? "Hold this slot" : "Pick another"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
