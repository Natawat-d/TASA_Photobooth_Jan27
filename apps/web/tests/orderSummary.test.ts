// The box at the top of a staff customer card: what they asked for when registering, and once
// an order is saved at the booth, that order (so the frames to hand over are the right ones).

import { describe, expect, it } from "vitest";
import { orderSummary } from "@/lib/orderSummary";
import type { Order } from "@/lib/types";

const order = (o: Partial<Order>): Order => ({ all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, ...o });
const asked = order({ all_prints: 1, free_prints: 1, minimal_frames: 2, luxury_frames: 2 });

describe("the top box of a staff card", () => {
  it("shows what they asked for until an order is saved", () => {
    const s = orderSummary({ order_saved_at: "", asked, order: asked });
    expect(s.title).toBe("Asked for when registering");
    expect(s.rows).toEqual([
      { label: "Prints", qty: 1, note: "1 free" },
      { label: "Minimal frames", qty: 2, note: "" },
      { label: "Luxury frames", qty: 2, note: "" },
    ]);
    expect(s.was).toBe("");
  });

  it("follows the order once it is changed at the booth, and keeps a line of what was asked", () => {
    const s = orderSummary({ order_saved_at: "2026-12-16T14:36:00+07:00", asked, order: order({ all_prints: 6, free_prints: 1, minimal_frames: 1, luxury_frames: 4 }) });
    expect(s.title).toBe("Their order · changed at the booth");
    expect(s.rows).toEqual([
      { label: "Prints", qty: 6, note: "1 free" },
      { label: "Minimal frames", qty: 1, note: "" },
      { label: "Luxury frames", qty: 4, note: "" },
    ]);
    expect(s.was).toBe("When registering: 1 print, 2 minimal frames, 2 luxury frames");
  });

  it("shows a frame taken off as 0, and an order saved unchanged as their order", () => {
    const off = orderSummary({ order_saved_at: "x", asked, order: order({ minimal_frames: 0, luxury_frames: 2 }) });
    expect(off.rows.find((r) => r.label === "Minimal frames")?.qty).toBe(0);
    const same = orderSummary({ order_saved_at: "x", asked, order: asked });
    expect([same.title, same.was]).toEqual(["Their order", ""]);
  });

  it("leaves out frames nobody asked for or ordered", () => {
    const s = orderSummary({ order_saved_at: "", asked: order({}), order: order({}) });
    expect(s.rows.map((r) => r.label)).toEqual(["Prints"]);
  });
});
