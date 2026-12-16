import type { Order } from "./types";

export type SummaryRow = { label: string; qty: number; note: string };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The box at the top of a staff customer card. Before an order is saved: what they asked for
 * when registering. Once it is saved at the booth: that order, with a line of what was asked.
 * Prints always show, with how many are free; a frame shows when it was asked for or ordered.
 */
export function orderSummary(c: { order_saved_at: string; order: Order; asked: Order }): { title: string; rows: SummaryRow[]; was: string } {
  const saved = Boolean(c.order_saved_at);
  const o = saved ? c.order : c.asked;
  const rows: SummaryRow[] = [
    { label: "Prints", qty: o.all_prints, note: `${o.free_prints} free` },
    { label: "Minimal frames", qty: o.minimal_frames, note: "" },
    { label: "Luxury frames", qty: o.luxury_frames, note: "" },
  ].filter((r) => r.label === "Prints" || r.qty > 0 || (r.label === "Minimal frames" ? c.asked.minimal_frames : c.asked.luxury_frames) > 0);
  if (!saved) return { title: "Asked for when registering", rows, was: "" };
  const a = c.asked;
  const changed = (["all_prints", "free_prints", "minimal_frames", "luxury_frames"] as const).some((k) => a[k] !== o[k]);
  if (!changed) return { title: "Their order", rows, was: "" };
  const parts = [
    count(a.all_prints, "print", "prints"),
    ...(a.minimal_frames ? [count(a.minimal_frames, "minimal frame", "minimal frames")] : []),
    ...(a.luxury_frames ? [count(a.luxury_frames, "luxury frame", "luxury frames")] : []),
  ];
  return { title: "Their order · changed at the booth", rows, was: `When registering: ${parts.join(", ")}` };
}
