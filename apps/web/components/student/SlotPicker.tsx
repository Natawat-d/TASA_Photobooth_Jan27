"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Eyebrow, Notice, btn } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import type { MyView, SlotsView } from "@/lib/view";
import { Steps } from "./Steps";

const REFRESH_MS = 20_000;

export function SlotPicker({ initial, view }: { initial: SlotsView; view: MyView }) {
  const router = useRouter();
  const [slots, setSlots] = useState(initial);
  const [day, setDay] = useState(() => view.booking?.date ?? initial.days.find((d) => d.slots.some((s) => s.state === "free"))?.date ?? initial.days[0]?.date ?? "");
  const [picked, setPicked] = useState<{ date: string; time: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s = view.settings;
  const mine = view.booking;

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

  const current = slots.days.find((d) => d.date === day) ?? slots.days[0];
  // If someone took the slot while it was selected, drop the selection.
  const stillFree = picked && slots.days.find((d) => d.date === picked.date)?.slots.find((x) => x.time === picked.time)?.state === "free";

  const book = async () => {
    if (!picked) return;
    setBusy(true);
    setError("");
    try {
      await api<MyView>("/api/book", { method: "POST", body: { date: picked.date, time: picked.time } });
      router.push("/pay");
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setPicked(null);
      setBusy(false);
      void reload();
    }
  };

  if (!current) {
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
        The slot is held for {s.hold_minutes} minutes while you pay the {baht(s.deposit_amount)} deposit.
      </p>

      {mine && (
        <Notice tone="info" className="mt-3">
          You have <strong>{mine.day_label} · {mine.time_label}</strong>. Picking another slot gives this one up.{" "}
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
        {slots.days.map((d) => {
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
              <span className={`text-[11px] ${active ? "text-[var(--tasa-gold)]" : "text-[var(--tasa-muted)]"}`}>{free === 0 ? "Full" : `${free} free`}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {current.slots.map((slot) => {
          const selected = picked?.date === current.date && picked.time === slot.time;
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
              onClick={() => setPicked({ date: current.date, time: slot.time, label: `${current.label} · ${slot.label}` })}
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
              <Eyebrow className="!text-[var(--tasa-gold)]">{stillFree ? "Selected" : "Just taken"}</Eyebrow>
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
