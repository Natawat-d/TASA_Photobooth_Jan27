import type { Customer, Order, Settings } from "./types";

export type BalanceLine = { label: string; qty: number; unit: number; amount: number };
export type Balance = { lines: BalanceLine[]; total: number; deposit: number; due: number };

type Prices = Pick<
  Settings,
  | "package_price"
  | "deposit_amount"
  | "price_minimal_frame"
  | "price_luxury_frame"
  | "price_extra_print"
  | "price_extra_time"
  | "price_external_print"
> & {
  /** What the first line of the balance is called. "Package" unless a product says otherwise. */
  package_label?: string;
};

/**
 * What a customer owes at the booth.
 * total = package + prints beyond the free ones + frames + extra time + external prints.
 * The deposit is taken off only when it was actually paid.
 */
export function computeBalance(prices: Prices, order: Order, depositPaid: boolean): Balance {
  const chargedPrints = Math.max(0, order.all_prints - order.free_prints);
  const candidates: BalanceLine[] = [
    { label: prices.package_label ?? "Package", qty: 1, unit: prices.package_price, amount: prices.package_price },
    { label: "Extra prints", qty: chargedPrints, unit: prices.price_extra_print, amount: chargedPrints * prices.price_extra_print },
    { label: "Luxury frames", qty: order.luxury_frames, unit: prices.price_luxury_frame, amount: order.luxury_frames * prices.price_luxury_frame },
    { label: "Minimal frames", qty: order.minimal_frames, unit: prices.price_minimal_frame, amount: order.minimal_frames * prices.price_minimal_frame },
    { label: "Extra time", qty: order.extra_time, unit: prices.price_extra_time, amount: order.extra_time * prices.price_extra_time },
    { label: "External prints", qty: order.external_print, unit: prices.price_external_print, amount: order.external_print * prices.price_external_print },
  ];
  const lines = candidates.filter((l, i) => i === 0 || l.qty > 0);
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  const deposit = depositPaid ? prices.deposit_amount : 0;
  return { lines, total, deposit, due: Math.max(0, total - deposit) };
}

/** The order staff start from at the booth: what the student asked for when registering. */
export function defaultOrder(settings: Pick<Settings, "included_prints">, customer: Customer): Order {
  return {
    all_prints: settings.included_prints + customer.extra_prints,
    free_prints: settings.included_prints,
    luxury_frames: customer.luxury_frames,
    minimal_frames: customer.minimal_frames,
    extra_time: 0,
    external_print: 0,
  };
}
