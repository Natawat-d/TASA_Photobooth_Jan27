import { describe, expect, it } from "vitest";
import { computeBalance, defaultOrder } from "@/lib/pricing";
import { parseSettings } from "@/lib/settings";
import { makeCustomer } from "./factories";

const settings = parseSettings([]); // the built-in defaults

describe("settings defaults", () => {
  it("start from the agreed prices", () => {
    expect(settings.package_price).toBe(299);
    expect(settings.deposit_amount).toBe(100);
    expect(settings.hold_minutes).toBe(15);
    expect(settings.price_minimal_frame).toBe(60);
    expect(settings.price_luxury_frame).toBe(80);
    expect(settings.price_extra_print).toBe(40);
    expect(settings.included_prints).toBe(1);
  });

  it("take a value from the sheet over the default, and ignore a broken number", () => {
    const s = parseSettings([
      { key: "package_price", value: "349" },
      { key: "deposit_amount", value: "abc" },
      { key: "registration_open", value: "no" },
    ]);
    expect(s.package_price).toBe(349);
    expect(s.deposit_amount).toBe(100);
    expect(s.registration_open).toBe(false);
  });
});

describe("computeBalance", () => {
  const base = { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0 };

  it("leaves 199 ฿ to pay on the day for the plain package after the deposit", () => {
    const b = computeBalance(settings, base, true);
    expect(b.total).toBe(299);
    expect(b.deposit).toBe(100);
    expect(b.due).toBe(199);
  });

  it("charges the whole 299 ฿ when no deposit was paid", () => {
    expect(computeBalance(settings, base, false).due).toBe(299);
  });

  it("adds frames and the prints beyond the free ones", () => {
    const b = computeBalance(settings, { ...base, all_prints: 3, luxury_frames: 1, minimal_frames: 2 }, true);
    // 299 + 2 extra prints × 40 + 1 × 80 + 2 × 60 = 579
    expect(b.total).toBe(579);
    expect(b.due).toBe(479);
    expect(b.lines.map((l) => l.amount)).toEqual([299, 80, 80, 120]);
  });

  it("never charges for more free prints than were printed", () => {
    expect(computeBalance(settings, { ...base, all_prints: 1, free_prints: 3 }, true).total).toBe(299);
  });
});

describe("defaultOrder", () => {
  it("starts the booth order from what the student asked for at registration", () => {
    const order = defaultOrder(settings, makeCustomer({ extra_prints: 2, luxury_frames: 1, minimal_frames: 0 }));
    expect(order).toEqual({
      all_prints: 3,
      free_prints: 1,
      luxury_frames: 1,
      minimal_frames: 0,
      extra_time: 0,
      external_print: 0,
    });
  });
});
