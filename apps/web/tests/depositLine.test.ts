// What the booking page takes off for the deposit. The deposit is not needed to come, so a
// customer who has not sent one must never see it taken off what they will pay.

import { describe, expect, it } from "vitest";
import { depositOff } from "@/lib/orderPay";

const STUDIO = 150;

describe("depositOff", () => {
  it("takes nothing off for someone who has not sent a deposit, wherever they are", () => {
    for (const status of ["registered", "slot_held", "slip_rejected", "arrived", "shooting", "done"] as const) {
      expect(depositOff({ status, estimateDeposit: 0, productDeposit: STUDIO, saved: false }), status).toBeNull();
    }
  });

  it("takes a deposit whose slip is being checked off the estimate, and says so", () => {
    expect(depositOff({ status: "slip_submitted", estimateDeposit: 0, productDeposit: STUDIO, saved: false })).toEqual({ amount: STUDIO, state: "checking" });
  });

  it("takes an accepted deposit off", () => {
    expect(depositOff({ status: "confirmed", estimateDeposit: STUDIO, productDeposit: STUDIO, saved: false })).toEqual({ amount: STUDIO, state: "paid" });
    expect(depositOff({ status: "shooting", estimateDeposit: STUDIO, productDeposit: STUDIO, saved: true })).toEqual({ amount: STUDIO, state: "paid" });
  });

  it("goes by what staff counted once they saved the order: a slip still being checked is not taken off", () => {
    expect(depositOff({ status: "slip_submitted", estimateDeposit: 0, productDeposit: STUDIO, saved: true })).toBeNull();
  });
});
