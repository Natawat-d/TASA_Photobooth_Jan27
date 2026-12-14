import type { Product } from "./products";
import type { Claim, Customer, Slot, SlotState, Status } from "./types";

/** What names one slot: the same date and time may exist once for each product. */
export type SlotKey = { product: Product; date: string; time: string };

export const sameSlot = (a: SlotKey, b: SlotKey): boolean => a.product === b.product && a.date === b.date && a.time === b.time;

/** A claim that currently keeps its slot from being booked by anyone else. */
export function isLive(claim: Claim, nowMs: number): boolean {
  if (claim.status === "submitted" || claim.status === "confirmed") return true;
  if (claim.status === "held") {
    const until = claim.hold_until ? Date.parse(claim.hold_until) : NaN;
    return Number.isFinite(until) && until > nowMs;
  }
  return false;
}

/**
 * Who has a slot: the live claim highest in the sheet. Appends land in arrival order,
 * so when two people claim the same slot at once the first one saved wins.
 */
export function winnerFor(claims: Claim[], slot: SlotKey, nowMs: number): Claim | null {
  let winner: Claim | null = null;
  for (const c of claims) {
    if (!sameSlot(c, slot) || !isLive(c, nowMs)) continue;
    if (!winner || c.row < winner.row) winner = c;
  }
  return winner;
}

/**
 * The slot a customer really has: their most recent live claim that is also the winner of
 * its slot. Most recent, so that changing slot replaces the old booking.
 */
export function liveClaimOf(claims: Claim[], customerId: string, nowMs: number): Claim | null {
  let mine: Claim | null = null;
  for (const c of claims) {
    if (c.customer_id !== customerId || !isLive(c, nowMs)) continue;
    if (winnerFor(claims, c, nowMs)?.claim_id !== c.claim_id) continue;
    if (!mine || c.row > mine.row) mine = c;
  }
  return mine;
}

export function slotStates(slots: Slot[], claims: Claim[], nowMs: number): SlotState[] {
  return slots.map((slot) => {
    const claim = winnerFor(claims, slot, nowMs);
    return { ...slot, state: claim ? (claim.status as SlotState["state"]) : "free", claim };
  });
}

export function deriveStatus(customer: Customer, claim: Claim | null, _nowMs: number): Status {
  if (customer.cancelled_at) return "cancelled";
  if (customer.no_show_at) return "no_show";
  if (customer.done_at) return "done";
  if (customer.started_at) return "shooting";
  if (customer.arrived_at) return "arrived";
  if (!claim) return "registered";
  if (claim.status === "confirmed") return "confirmed";
  if (claim.status === "submitted") return "slip_submitted";
  return claim.reject_reason ? "slip_rejected" : "slot_held";
}

/**
 * Which email a booking calls for as it stands: the confirmation once it is confirmed, the
 * rejection while it is held after a rejected slip, and none in any other state.
 */
export function noticeKind(claim: Pick<Claim, "status" | "reject_reason">): "confirm" | "reject" | null {
  if (claim.status === "confirmed") return "confirm";
  if (claim.status === "held" && claim.reject_reason.trim()) return "reject";
  return null;
}
