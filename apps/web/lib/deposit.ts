// What a paid deposit brings: the reference number, the Early Bird offer, and the right to be
// checked in. Pure, so the pages and the server go by the same rules.

import { formatDateTime, parseIsoMs } from "./time";
import type { Claim, Customer, Settings } from "./types";

// ── the reference number ────────────────────────────────────────────────────

/**
 * A reference number is "TS-" and six digits. The letters keep it apart from a queue number
 * and from the bank's own reference on a slip.
 */
const REF_PREFIX = "TS-";
export const REF_MIN = 100_000;
export const REF_MAX = 999_999;

/** A reference number no booking in the sheet has. `pick` gives a number from REF_MIN to REF_MAX. */
export function newRefNo(claims: Pick<Claim, "ref_no">[], pick: () => number): string {
  const used = new Set(claims.map((c) => c.ref_no));
  let ref: string;
  do ref = `${REF_PREFIX}${pick()}`;
  while (used.has(ref));
  return ref;
}

/** Reads a reference number the way people type it: "ts 482 715", "482715". Null when it is not one. */
export function readRefNo(typed: string): string | null {
  const m = /^\s*(?:ts)?[\s-]*((?:\d[\s-]*){6})$/i.exec(typed);
  return m ? REF_PREFIX + m[1].replace(/\D/g, "") : null;
}

/**
 * The address in a customer's QR code. Scanned by staff it opens that customer: by the
 * reference number once the deposit is in, and by the pass before that.
 */
export function staffLink(origin: string, passCode: string, refNo: string): string {
  return refNo ? `${origin}/staff?ref=${encodeURIComponent(refNo)}` : `${origin}/staff?pass=${encodeURIComponent(passCode)}`;
}

// ── Early Bird ──────────────────────────────────────────────────────────────

/**
 * open:    no deposit yet, and there is still time to pay it
 * waiting: the slip came in time and staff have not looked at it yet
 * yes:     the deposit was sent in time and accepted
 * none:    too late, or there is no Early Bird offer
 */
export type EarlyBirdState = "open" | "waiting" | "yes" | "none";
export type EarlyBird = {
  state: EarlyBirdState;
  /** The last moment to pay, e.g. "15 Dec, 11:59 PM". Empty when there is no offer. */
  until: string;
  /** What they get, from the Settings tab. */
  offer: string;
};

/**
 * Early Bird goes by when the deposit was sent, not by when someone registered: registering
 * alone brings nothing. A slip sent in time counts however long staff take to check it.
 */
export function earlyBirdOf(settings: Pick<Settings, "early_bird_cutoff" | "early_bird_offer">, claim: Claim | null, nowMs: number): EarlyBird {
  const cutoff = parseIsoMs(settings.early_bird_cutoff);
  if (!Number.isFinite(cutoff)) return { state: "none", until: "", offer: "" };
  const about = { until: formatDateTime(settings.early_bird_cutoff), offer: settings.early_bird_offer.trim() };
  if (claim?.status === "submitted" || claim?.status === "confirmed") {
    const sent = parseIsoMs(claim.deposit_at);
    if (!Number.isFinite(sent) || sent > cutoff) return { state: "none", ...about };
    return { state: claim.status === "confirmed" ? "yes" : "waiting", ...about };
  }
  return { state: nowMs <= cutoff ? "open" : "none", ...about };
}

// ── check-in ────────────────────────────────────────────────────────────────

/**
 * Whether this person cannot be checked in because their deposit is not in. Someone staff
 * added at the desk without a slot pays there, so they may; someone already at the booth is
 * never sent back.
 */
export function needsDeposit(c: Pick<Customer, "source" | "arrived_at" | "started_at" | "done_at">, claim: Pick<Claim, "status"> | null): boolean {
  if (c.arrived_at || c.started_at || c.done_at) return false;
  if (claim) return claim.status !== "confirmed";
  return c.source !== "walk-in";
}
