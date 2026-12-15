// The POS: stock of frames and print paper, and what was sold and paid on a day. Pure.

import { liveClaimOf } from "./booking";
import { depositPaid } from "./deposit";
import { productInfo } from "./products";
import { normalizeDate, parseIsoMs, todayBangkok } from "./time";
import type { Bag, Claim, Customer, QuickSale, Settings, StockItem, StockMove } from "./types";

/** The rehearsal days from the `test_days` setting: what happens on them is not counted. */
export function testDaysOf(settings: Pick<Settings, "test_days">): Set<string> {
  return new Set(
    (settings.test_days ?? "")
      .split(/[,\s]+/)
      .map((d) => normalizeDate(d.trim()))
      .filter((d): d is string => Boolean(d)),
  );
}

/** The Bangkok day of a moment, or "" when it cannot be read. */
const dayOf = (iso: string) => {
  const ms = parseIsoMs(iso);
  return Number.isFinite(ms) ? todayBangkok(ms) : "";
};

export const STOCK_ITEMS: { item: StockItem; label: string; low: number }[] = [
  { item: "minimal_frame", label: "Minimal frames", low: 5 },
  { item: "luxury_frame", label: "Luxury frames", low: 5 },
  { item: "paper", label: "6x4 photo paper", low: 20 },
];

export type SaleItems = Pick<QuickSale, "minimal_frames" | "luxury_frames" | "extra_prints" | "external_prints">;

/** What a quick sale costs, at the prices in the Settings tab. */
export function saleTotal(settings: Pick<Settings, "price_minimal_frame" | "price_luxury_frame" | "price_extra_print" | "price_external_print">, items: SaleItems): number {
  return (
    items.minimal_frames * settings.price_minimal_frame +
    items.luxury_frames * settings.price_luxury_frame +
    items.extra_prints * settings.price_extra_print +
    items.external_prints * settings.price_external_print
  );
}

type OrderRow = Pick<Customer, "order_saved_at" | "arrived_at" | "cancelled_at" | "test" | "o_all_prints" | "o_free_prints" | "o_luxury_frames" | "o_minimal_frames" | "o_external_print">;

/**
 * The orders that count as sold: saved, for someone who has checked in (an order saved before
 * they come is a pre-order: nothing is handed over yet), not withdrawn, and not a test account.
 */
const counted = <T extends OrderRow>(customers: T[]) => customers.filter((c) => c.order_saved_at && c.arrived_at && !c.cancelled_at && c.test !== "yes");
const live = (sales: QuickSale[]) => sales.filter((s) => !s.void_at);

/** How much of one item each order and sale uses. Every print uses a sheet, the free ones too. */
function usedBy(item: StockItem, c: OrderRow | null, s: QuickSale | null): number {
  if (c) return item === "minimal_frame" ? c.o_minimal_frames : item === "luxury_frame" ? c.o_luxury_frames : c.o_all_prints + c.o_external_print;
  if (s) return item === "minimal_frame" ? s.minimal_frames : item === "luxury_frame" ? s.luxury_frames : s.extra_prints + s.external_prints;
  return 0;
}

export type StockLevel = { item: StockItem; label: string; received: number; used: number; left: number; low: boolean };

/** For each item: what staff entered, what orders and quick sales used, and what is left. */
export function stockLevels(customers: OrderRow[], sales: QuickSale[], moves: StockMove[], testDays: Set<string> = new Set()): StockLevel[] {
  // A rehearsal day's orders and quick sales did not hand anything over for real.
  const orders = counted(customers).filter((c) => !testDays.has(dayOf(c.arrived_at)));
  const quick = live(sales).filter((s) => !testDays.has(dayOf(s.at)));
  return STOCK_ITEMS.map(({ item, label, low }) => {
    const received = moves.filter((m) => m.item === item).reduce((n, m) => n + m.qty, 0);
    const used = orders.reduce((n, c) => n + usedBy(item, c, null), 0) + quick.reduce((n, s) => n + usedBy(item, null, s), 0);
    const left = received - used;
    return { item, label, received, used, left, low: left <= low };
  });
}

export type DaySales = {
  /** Deposits accepted for slots on that day (the booth day the customer reserved). */
  deposits: { count: number; amount: number };
  /** Money for session orders, by when it was first paid: typed in at the booth, and by approved slips. */
  booth_cash: number;
  booth_slip: number;
  quick_cash: number;
  quick_promptpay: number;
  /** Bag drop-offs paid that day: how many bags, and the money, by how it was paid. */
  bags: { count: number; amount: number; cash: number; promptpay: number };
  total: number;
  /** What was sold: sessions by their saved orders, and the add-ons from orders and quick sales. */
  items: { sessions: number; minimal_frames: number; luxury_frames: number; extra_prints: number; free_prints: number; external_prints: number };
};

/**
 * The sales of one Bangkok day, or of every day when `day` is "". With `includeTests`, test
 * accounts count too: that is the test day's own view, for the Tests page.
 */
export function salesOf(
  day: string,
  customers: Customer[],
  claims: Claim[],
  sales: QuickSale[],
  settings: Settings,
  nowMs: number,
  opts: { includeTests?: boolean; bags?: Bag[] } = {},
): DaySales {
  const testDays = testDaysOf(settings);
  // "" is every day but the rehearsal days.
  const on = (iso: string) => {
    const d = dayOf(iso);
    return Boolean(d) && (day ? d === day : !testDays.has(d));
  };
  const out: DaySales = {
    deposits: { count: 0, amount: 0 },
    booth_cash: 0,
    booth_slip: 0,
    quick_cash: 0,
    quick_promptpay: 0,
    bags: { count: 0, amount: 0, cash: 0, promptpay: 0 },
    total: 0,
    items: { sessions: 0, minimal_frames: 0, luxury_frames: 0, extra_prints: 0, free_prints: 0, external_prints: 0 },
  };
  for (const c of customers) {
    if (c.cancelled_at || (c.test === "yes" && !opts.includeTests)) continue;
    const claim = liveClaimOf(claims, c.id, nowMs);
    // A deposit counts on the booth day of the slot it pays for.
    if (claim && depositPaid(claim) && (day ? claim.date === day : !testDays.has(claim.date))) {
      out.deposits.count++;
      out.deposits.amount += productInfo(settings, claim.product).deposit;
    }
    if (on(c.paid_at)) {
      out.booth_cash += c.balance_paid;
      out.booth_slip += c.paid_transfer;
    }
    // Sold on the day they checked in: an order saved before they come does not count yet.
    if (c.order_saved_at && c.arrived_at && on(c.arrived_at)) {
      out.items.sessions++;
      out.items.minimal_frames += c.o_minimal_frames;
      out.items.luxury_frames += c.o_luxury_frames;
      out.items.extra_prints += Math.max(0, c.o_all_prints - c.o_free_prints);
      out.items.free_prints += Math.min(c.o_all_prints, c.o_free_prints);
      out.items.external_prints += c.o_external_print;
    }
  }
  for (const s of live(sales)) {
    if (!on(s.at)) continue;
    if (s.method === "promptpay") out.quick_promptpay += s.total;
    else out.quick_cash += s.total;
    out.items.minimal_frames += s.minimal_frames;
    out.items.luxury_frames += s.luxury_frames;
    out.items.extra_prints += s.extra_prints;
    out.items.external_prints += s.external_prints;
  }
  // A drop-off counts on the day it was paid; a cancelled one (its money given back) does not.
  const testers = new Set(customers.filter((c) => c.test === "yes").map((c) => c.id));
  for (const b of opts.bags ?? []) {
    if (b.status !== "paid" || !on(b.decided_at) || (testers.has(b.customer_id) && !opts.includeTests)) continue;
    out.bags.count += b.m_bags + b.l_bags;
    out.bags.amount += b.total;
    if (b.method === "cash") out.bags.cash += b.total;
    else out.bags.promptpay += b.total;
  }
  out.total = out.deposits.amount + out.booth_cash + out.booth_slip + out.quick_cash + out.quick_promptpay + out.bags.amount;
  return out;
}
