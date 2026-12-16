"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/ui";
import { formatDateTime, nowIso } from "@/lib/time";
import { useStaff } from "./StaffData";

const TABS = [
  { href: "/staff", label: "Customers" },
  { href: "/staff/slips", label: "Slips" },
  { href: "/staff/schedule", label: "Schedule" },
  { href: "/staff/today", label: "Booth day" },
  { href: "/staff/stations", label: "Stations" },
  { href: "/staff/props", label: "Props" },
  { href: "/staff/bags", label: "Bags" },
  { href: "/staff/sales", label: "Sales" },
  { href: "/staff/tests", label: "Tests" },
];

export function StaffNav() {
  const path = usePathname();
  const { data, error, loadedAt, refresh } = useStaff();
  const [spinning, setSpinning] = useState(false);
  const bagsWaiting = data?.bags_waiting ?? 0;
  // The Slips tab lists every slip to check, bag drop-offs included.
  const waiting = (data?.slips_waiting ?? 0) + bagsWaiting;

  const reload = async () => {
    setSpinning(true);
    await refresh(true);
    setSpinning(false);
  };

  return (
    <div className="border-b border-[var(--tasa-cream-deep)] bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 min-[430px]:px-4">
        {/* Rows of three on a phone, so no tab is hidden off the edge; one row from a tablet up,
            which scrolls sideways on its own when a narrow tablet cannot fit every tab. */}
        <nav aria-label="Staff views" className="grid min-w-0 flex-1 grid-cols-3 sm:flex sm:gap-1 sm:overflow-x-auto">
          {TABS.map((tab) => {
            const active = tab.href === "/staff" ? path === "/staff" : path.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-center gap-1 whitespace-nowrap border-b-4 px-1 py-2 text-[12.5px] font-semibold transition min-[430px]:gap-1.5 min-[430px]:text-sm sm:justify-start sm:px-3 sm:py-3 ${active ? "border-[var(--tasa-red)] text-[var(--tasa-navy)]" : "border-transparent text-[var(--tasa-muted)] hover:text-[var(--tasa-navy)]"}`}
              >
                {tab.label}
                {tab.href === "/staff/slips" && waiting > 0 && (
                  <span className="rounded-full bg-[var(--tasa-red)] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{waiting}</span>
                )}
                {tab.href === "/staff/bags" && bagsWaiting > 0 && (
                  <span className="rounded-full bg-[var(--tasa-red)] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{bagsWaiting}</span>
                )}
              </Link>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={() => void reload()}
          disabled={spinning}
          aria-label="Refresh the list"
          title={loadedAt ? `Last loaded ${formatDateTime(nowIso(loadedAt)).split(", ")[1]}` : undefined}
          className="shrink-0 whitespace-nowrap px-1 py-2 text-xs text-[var(--tasa-muted)] hover:text-[var(--tasa-navy)]"
        >
          <span aria-hidden className={`inline-block text-base leading-none ${spinning ? "animate-spin" : ""}`}>↻</span>
          <span className="ml-1 hidden sm:inline">
            {spinning ? "Refreshing…" : loadedAt ? formatDateTime(nowIso(loadedAt)).split(", ")[1] : "Loading…"}
          </span>
        </button>
      </div>
      {error && (
        <div className="mx-auto max-w-5xl px-4 pb-2">
          <Notice tone="error">{error} The list below may be out of date.</Notice>
        </div>
      )}
    </div>
  );
}
