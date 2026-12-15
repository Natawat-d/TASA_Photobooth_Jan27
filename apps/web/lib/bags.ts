// Bag drop-off: customers leave bags at the booth while they shoot. Pure: no reading or writing.

import type { Bag, Settings } from "./types";

/** The most bags one drop-off holds; more is a second drop-off after this one is given back. */
export const MAX_BAGS = 10;

/**
 * Where a drop-off is, for the pages: asked for and not paid, slip being checked, slip rejected,
 * paid (bags not left yet), bags held, bags given back, or cancelled.
 */
export type BagStage = "requested" | "waiting" | "rejected" | "paid" | "held" | "returned" | "cancelled";

export function bagStage(b: Pick<Bag, "status" | "dropped_at" | "returned_at">): BagStage {
  if (b.status === "cancelled") return "cancelled";
  if (b.status !== "paid") return b.status;
  if (b.returned_at) return "returned";
  return b.dropped_at ? "held" : "paid";
}

/** Still in hand: not cancelled and not given back. A person has at most one at a time. */
export const isOpenBag = (b: Pick<Bag, "status" | "dropped_at" | "returned_at">): boolean => {
  const stage = bagStage(b);
  return stage !== "cancelled" && stage !== "returned";
};

/** "1 × M, 2 × L" */
export const bagCounts = (b: Pick<Bag, "m_bags" | "l_bags">): string =>
  [b.m_bags ? `${b.m_bags} × M` : "", b.l_bags ? `${b.l_bags} × L` : ""].filter(Boolean).join(", ");

/** What a drop-off costs at the prices in the Settings tab. */
export function bagTotal(settings: Pick<Settings, "bag_price_m" | "bag_price_l">, m: number, l: number): number {
  return m * settings.bag_price_m + l * settings.bag_price_l;
}

/**
 * The drop-off's number, from its row in the Bags tab: row 2 is BG-001. Rows are only ever
 * added, so two drop-offs never share a number, even when two desks confirm at the same moment.
 */
export function bagRef(row: number): string {
  return `BG-${String(Math.max(1, row - 1)).padStart(3, "0")}`;
}
