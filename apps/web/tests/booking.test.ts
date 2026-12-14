import { describe, expect, it } from "vitest";
import { deriveStatus, isLive, liveClaimOf, slotStates, winnerFor } from "@/lib/booking";
import type { Claim, Customer } from "@/lib/types";
import { makeClaim, makeCustomer } from "./factories";

const NOW = Date.parse("2027-01-10T10:00:00+07:00");
const FUTURE = "2027-01-10T10:10:00+07:00";
const PAST = "2027-01-10T09:59:00+07:00";

describe("isLive", () => {
  it("treats a hold as live only until it runs out", () => {
    expect(isLive(makeClaim({ status: "held", hold_until: FUTURE }), NOW)).toBe(true);
    expect(isLive(makeClaim({ status: "held", hold_until: PAST }), NOW)).toBe(false);
    expect(isLive(makeClaim({ status: "held", hold_until: "" }), NOW)).toBe(false);
  });

  it("keeps submitted and confirmed claims live whatever the hold time says", () => {
    expect(isLive(makeClaim({ status: "submitted", hold_until: PAST }), NOW)).toBe(true);
    expect(isLive(makeClaim({ status: "confirmed", hold_until: PAST }), NOW)).toBe(true);
  });

  it.each(["lost", "released", "cancelled"] as const)("never treats a %s claim as live", (status) => {
    expect(isLive(makeClaim({ status, hold_until: FUTURE }), NOW)).toBe(false);
  });
});

describe("winnerFor", () => {
  const slot = { product: "studio", date: "2027-01-20", time: "08:30" } as const;

  it("gives the slot to the live claim highest in the sheet", () => {
    const claims = [
      makeClaim({ ...slot, row: 5, claim_id: "late", status: "held", hold_until: FUTURE }),
      makeClaim({ ...slot, row: 3, claim_id: "first", status: "held", hold_until: FUTURE }),
    ];
    expect(winnerFor(claims, slot, NOW)?.claim_id).toBe("first");
  });

  it("skips an expired hold above a live one", () => {
    const claims = [
      makeClaim({ ...slot, row: 2, claim_id: "expired", status: "held", hold_until: PAST }),
      makeClaim({ ...slot, row: 3, claim_id: "live", status: "held", hold_until: FUTURE }),
    ];
    expect(winnerFor(claims, slot, NOW)?.claim_id).toBe("live");
  });

  it("returns nothing for a slot nobody holds", () => {
    const claims = [makeClaim({ date: "2027-01-20", time: "09:00", status: "confirmed" })];
    expect(winnerFor(claims, slot, NOW)).toBeNull();
  });
});

describe("liveClaimOf", () => {
  it("ignores a customer's claim that lost its slot to an earlier row", () => {
    const claims = [
      makeClaim({ row: 2, claim_id: "a", customer_id: "c1", status: "held", hold_until: FUTURE }),
      makeClaim({ row: 3, claim_id: "b", customer_id: "c2", status: "held", hold_until: FUTURE }),
    ];
    expect(liveClaimOf(claims, "c1", NOW)?.claim_id).toBe("a");
    expect(liveClaimOf(claims, "c2", NOW)).toBeNull();
  });
});

describe("liveClaimOf: a customer with more than one live booking", () => {
  it("counts the most recent one, so a change of slot replaces the old one", () => {
    const claims = [
      makeClaim({ row: 2, claim_id: "old", customer_id: "c1", time: "08:30", status: "held", hold_until: FUTURE }),
      makeClaim({ row: 3, claim_id: "new", customer_id: "c1", time: "08:45", status: "held", hold_until: FUTURE }),
    ];
    expect(liveClaimOf(claims, "c1", NOW)?.claim_id).toBe("new");
  });
});

describe("slotStates", () => {
  it("reports each slot as free or by the state of its winner", () => {
    const slots = [
      { date: "2027-01-20", time: "08:30", open: true, product: "studio" as const },
      { date: "2027-01-20", time: "08:45", open: true, product: "studio" as const },
      { date: "2027-01-20", time: "09:00", open: true, product: "studio" as const },
      { date: "2027-01-20", time: "09:15", open: true, product: "studio" as const },
    ];
    const claims = [
      makeClaim({ row: 2, time: "08:30", status: "confirmed", customer_id: "c1" }),
      makeClaim({ row: 3, time: "08:45", status: "held", hold_until: PAST, customer_id: "c2" }),
      makeClaim({ row: 4, time: "09:00", status: "submitted", customer_id: "c3" }),
      makeClaim({ row: 5, time: "09:15", status: "held", hold_until: FUTURE, customer_id: "c4" }),
    ];
    const states = slotStates(slots, claims, NOW);
    expect(states.map((s) => s.state)).toEqual(["confirmed", "free", "submitted", "held"]);
    expect(states[0].claim?.customer_id).toBe("c1");
    expect(states[1].claim).toBeNull();
  });
});

describe("deriveStatus", () => {
  const c = (over: Partial<Customer> = {}) => makeCustomer(over);
  const cl = (over: Partial<Claim>) => makeClaim(over);

  it.each([
    ["registered", c(), null],
    ["slot_held", c(), cl({ status: "held", hold_until: FUTURE })],
    ["slip_rejected", c(), cl({ status: "held", hold_until: FUTURE, reject_reason: "Amount is wrong" })],
    ["slip_submitted", c(), cl({ status: "submitted" })],
    ["confirmed", c(), cl({ status: "confirmed" })],
    ["arrived", c({ arrived_at: FUTURE }), cl({ status: "confirmed" })],
    ["shooting", c({ arrived_at: FUTURE, started_at: FUTURE }), cl({ status: "confirmed" })],
    ["done", c({ arrived_at: FUTURE, started_at: FUTURE, done_at: FUTURE }), cl({ status: "confirmed" })],
    ["no_show", c({ no_show_at: FUTURE }), cl({ status: "confirmed" })],
    ["cancelled", c({ cancelled_at: FUTURE }), cl({ status: "confirmed" })],
    ["done", c({ done_at: FUTURE }), null], // a walk-in with no booking
  ] as const)("is %s", (expected, customer, claim) => {
    expect(deriveStatus(customer, claim, NOW)).toBe(expected);
  });
});
