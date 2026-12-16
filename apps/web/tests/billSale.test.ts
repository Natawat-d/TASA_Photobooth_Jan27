// A quick sale put on a customer's bill: the frames and prints join the order of the session
// they checked in for, what they owe goes up, and it shows on their phone with the QR. Stock
// is counted through the order, so nothing goes in the Sales tab.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { owedOf } from "@/lib/orderPay";
import { stockLevels } from "@/lib/pos";
import { TABS } from "@/lib/schema";
import { addSaleToBill, progress, register, saveOrder, setCancelled } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { billInput } from "@/lib/validate";
import { FakeSheets } from "./fakeSheets";

const STAFF = "staff@example.com";
const DAY = "2027-01-20";
const details = (name: string, extra: { luxury_frames?: number } = {}) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: extra.luxury_frames ?? 0, extra_prints: 0, notes: "",
});
const customer = async (id: string) => (await loadSnapshot({ fresh: true })).customers.find((c) => c.id === id)!;
const none = { minimal_frames: 0, luxury_frames: 0, extra_prints: 0, external_prints: 0, note: "" };
let sheet: FakeSheets;

// Prices from the Settings tab defaults: package 299, minimal frame 60, luxury frame 80, print 40.
describe("a quick sale on a customer's bill", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${DAY}T09:00:00+07:00`));
    sheet = new FakeSheets();
    setSheetsApi(sheet);
  });
  afterEach(() => void vi.useRealTimers());

  async function paidUp() {
    const ann = await register("ann@example.com", details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    await saveOrder(ann.id, { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 299 }, STAFF);
    return ann.id;
  }

  it("adds the items to their order and they owe the difference", async () => {
    const id = await paidUp();
    expect(owedOf(await customer(id))).toBe(0);

    const result = await addSaleToBill(id, { ...none, minimal_frames: 1, luxury_frames: 1, extra_prints: 2 }, STAFF);

    const after = await customer(id);
    expect([after.o_minimal_frames, after.o_luxury_frames, after.o_all_prints, after.o_free_prints]).toEqual([1, 1, 3, 1]);
    expect(after.balance_due).toBe(299 + 60 + 80 + 2 * 40);
    expect(after.balance_paid).toBe(299);
    expect(owedOf(after)).toBe(220);
    expect(result).toMatchObject({ added: 220, owed: 220 });
  });

  it("starts from what they asked for when no order was saved yet", async () => {
    const bo = await register("bo@example.com", details("Bo", { luxury_frames: 1 }));
    await progress(bo.id, "arrive", STAFF);

    await addSaleToBill(bo.id, { ...none, minimal_frames: 1 }, STAFF);

    const after = await customer(bo.id);
    expect(after.order_saved_at).not.toBe("");
    expect([after.o_luxury_frames, after.o_minimal_frames, after.o_all_prints, after.o_free_prints]).toEqual([1, 1, 1, 1]);
    expect(owedOf(after)).toBe(299 + 80 + 60);
  });

  it("counts the stock once, through the order, and writes no quick sale", async () => {
    const id = await paidUp();
    await addSaleToBill(id, { ...none, luxury_frames: 2 }, STAFF);

    const snap = await loadSnapshot({ fresh: true });
    expect(snap.sales ?? []).toEqual([]);
    const used = Object.fromEntries(stockLevels(snap.customers, snap.sales ?? [], snap.stockMoves ?? []).map((s) => [s.item, s.used]));
    expect(used.luxury_frame).toBe(2);
  });

  it("notes the sale on the order and in the Log tab", async () => {
    const id = await paidUp();
    await addSaleToBill(id, { ...none, minimal_frames: 1, extra_prints: 2, note: "for mum" }, STAFF);

    expect((await customer(id)).o_note).toContain("Quick sale: 1 minimal frame, 2 prints (for mum)");
    const log = sheet.tabRows(TABS.log).slice(1);
    expect(log.map((r) => r[5])).toEqual(["bill_sale"]);
    expect(log[0][6]).toContain("1 minimal frame, 2 prints");
    expect(log[0][6]).toContain("140 ฿");
  });

  it("refuses someone who has not checked in, a withdrawn session, and an empty sale", async () => {
    const cy = await register("cy@example.com", details("Cy"));
    await expect(addSaleToBill(cy.id, { ...none, luxury_frames: 1 }, STAFF)).rejects.toMatchObject({ code: "not_here", status: 409 });

    const id = await paidUp();
    await expect(addSaleToBill(id, none, STAFF)).rejects.toMatchObject({ code: "empty", status: 400 });

    await setCancelled(id, true, STAFF);
    await expect(addSaleToBill(id, { ...none, luxury_frames: 1 }, STAFF)).rejects.toMatchObject({ code: "not_here", status: 409 });
    expect((await customer(cy.id)).order_saved_at).toBe("");
  });

  it("keeps each item at most 99 on the order", async () => {
    const id = await paidUp();
    await addSaleToBill(id, { ...none, luxury_frames: 50 }, STAFF);
    await expect(addSaleToBill(id, { ...none, luxury_frames: 50 }, STAFF)).rejects.toMatchObject({ code: "invalid", status: 400 });
    expect((await customer(id)).o_luxury_frames).toBe(50);
  });
});

describe("the bill-sale input", () => {
  it("needs the customer", () => {
    expect(billInput.safeParse({ ...none, luxury_frames: 1 }).success).toBe(false);
    expect(billInput.parse({ ...none, luxury_frames: 1, customer_id: " C-1 " }).customer_id).toBe("C-1");
  });
});
