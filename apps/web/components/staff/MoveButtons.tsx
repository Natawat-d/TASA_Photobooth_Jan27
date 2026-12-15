"use client";

import { btn } from "@/components/ui";
import { sessionProduct } from "@/lib/products";
import { FINISHED, moveFrom } from "@/lib/stations";
import type { StaffCustomer, StationView } from "@/lib/view";
import { useStaff } from "./StaffData";
import { useCustomerChange } from "./useCustomerChange";

/** Where "next" and "back" would take a customer, by name: null when there is no such move. */
export function movesOf(c: StaffCustomer, stations: StationView[]): { next: string | null; back: string | null } {
  const name = (to: "next" | "back") => {
    // Each session walks its own path (an outdoor session to its own camera).
    const id = moveFrom({ status: c.status, station: c.place?.id ?? "", product: sessionProduct(c, c.booking) }, to, stations);
    if (id === null) return null;
    return id === FINISHED ? "Finish" : (stations.find((s) => s.id === id)?.name ?? null);
  };
  return { next: name("next"), back: name("back") };
}

/**
 * Sends a customer on to the next station, or back one. Shows nothing where there is no move:
 * at check-in and at the camera the step itself (Arrived, Start shoot, Done) is the button.
 */
export function MoveButtons({ customer: c, compact = false, quiet = false }: { customer: StaffCustomer; compact?: boolean; quiet?: boolean }) {
  const { data } = useStaff();
  const { busy, error, change } = useCustomerChange(c.id);
  const { next, back } = movesOf(c, data?.stations ?? []);
  if (!next && !back) return null;
  const size = compact ? "!px-3 !py-2 !text-xs" : "";
  return (
    <div>
      {/* On a board card the column is narrow: one button per line, so "Next" can name its station. */}
      <div className={compact ? "flex flex-col gap-1.5" : "flex flex-wrap gap-2"}>
        {next && (
          <button type="button" onClick={() => void change("next", { move: "next", from: c.place?.id })} disabled={Boolean(busy)} className={`${quiet ? btn.ghost : btn.navy} ${size} min-w-0 flex-1`}>
            <span className="truncate">{busy === "next" ? "Moving…" : next === "Finish" ? "Finish ✓" : `Next: ${next} →`}</span>
          </button>
        )}
        {back && (
          <button type="button" onClick={() => void change("back", { move: "back", from: c.place?.id })} disabled={Boolean(busy)} title={`Back to ${back}`} className={`${btn.ghost} ${size}`}>
            {busy === "back" ? "Moving…" : compact ? "← Back" : `← Back to ${back}`}
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-[var(--tasa-red)]">{error}</p>}
    </div>
  );
}
