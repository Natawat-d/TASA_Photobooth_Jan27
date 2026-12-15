// The POS: quick sales at the booth, stock of frames and print paper, and the day's sales.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { ServiceError, addStock, approveClaim, bookSlot, progress, recordSale, register, saveOrder, setCancelled, setTestAccount, staffReserve, submitSlip, voidSale } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1), 0xff, 0xd9]).toString("base64")}`;

let sheet: FakeSheets;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const pos = async () => staffView(await loadSnapshot({ fresh: true }), Date.now()).pos;
const left = async () => Object.fromEntries((await pos()).stock.map((s) => [s.item, s.left]));
const codeOf = async (p: Promise<unknown>) => p.then(() => "no error", (e) => (e instanceof ServiceError ? e.code : `other: ${e}`));
const none = { minimal_frames: 0, luxury_frames: 0, extra_prints: 0, external_prints: 0 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(`${DAY}T09:00:00+07:00`);
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["deposit_amount", "150", ""]);
  sheet.addRow(TABS.slots, [DAY, "10:00", "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("stock", () => {
  it("adds what staff receive, and takes off what session orders and quick sales use", async () => {
    await addStock({ item: "luxury_frame", qty: 20, note: "first box" }, STAFF);
    await addStock({ item: "minimal_frame", qty: 10, note: "" }, STAFF);
    await addStock({ item: "paper", qty: 100, note: "" }, STAFF);

    const ann = await register(mail("Ann"), details("Ann"));
    for (const action of ["arrive", "start", "done"] as const) await progress(ann.id, action, STAFF);
    // 3 prints (1 free), a luxury frame and an external print: 4 sheets of paper, 1 frame.
    await saveOrder(ann.id, { all_prints: 3, free_prints: 1, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 1, note: "", balance_paid: 0 }, STAFF);
    await recordSale({ ...none, minimal_frames: 2, extra_prints: 1, method: "cash", note: "" }, STAFF);

    expect(await left()).toEqual({ minimal_frame: 8, luxury_frame: 19, paper: 95 });
    const lux = (await pos()).stock.find((s) => s.item === "luxury_frame")!;
    expect([lux.received, lux.used, lux.low]).toEqual([20, 1, false]);
  });

  it("counts a correction down as well as up, and warns when an item runs low", async () => {
    await addStock({ item: "luxury_frame", qty: 6, note: "" }, STAFF);
    await addStock({ item: "luxury_frame", qty: -2, note: "two broken" }, STAFF);
    const lux = (await pos()).stock.find((s) => s.item === "luxury_frame")!;
    expect([lux.received, lux.left, lux.low]).toEqual([4, 4, true]);
  });

  it("does not count the order of a customer who was withdrawn", async () => {
    await addStock({ item: "luxury_frame", qty: 10, note: "" }, STAFF);
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    await saveOrder(ann.id, { all_prints: 1, free_prints: 1, luxury_frames: 2, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 0 }, STAFF);
    expect((await left()).luxury_frame).toBe(8);
    await setCancelled(ann.id, true, STAFF);
    expect((await left()).luxury_frame).toBe(10);
  });

  it("counts an order saved before check-in (a pre-order) only once the customer checks in", async () => {
    await addStock({ item: "minimal_frame", qty: 30, note: "" }, STAFF);
    await addStock({ item: "paper", qty: 110, note: "" }, STAFF);
    const ann = await register(mail("Ann"), details("Ann"));
    await saveOrder(ann.id, { all_prints: 1, free_prints: 0, luxury_frames: 0, minimal_frames: 1, extra_time: 0, external_print: 0, note: "", balance_paid: 0 }, STAFF);
    expect(await left()).toEqual({ minimal_frame: 30, luxury_frame: 0, paper: 110 });
    expect((await pos()).days[DAY].items.sessions).toBe(0);
    await progress(ann.id, "arrive", STAFF);
    expect(await left()).toEqual({ minimal_frame: 29, luxury_frame: 0, paper: 109 });
    expect((await pos()).days[DAY].items).toMatchObject({ sessions: 1, minimal_frames: 1, extra_prints: 1 });
  });

  it("refuses an unknown item or a zero amount", async () => {
    expect(await codeOf(addStock({ item: "luxury_frame", qty: 0, note: "" }, STAFF))).toBe("invalid");
  });
});

describe("quick sales", () => {
  it("are priced from the Settings tab and listed newest first", async () => {
    const a = await recordSale({ ...none, luxury_frames: 1, extra_prints: 2, method: "promptpay", note: "family" }, STAFF);
    expect(a.total).toBe(80 + 2 * 40);
    at(`${DAY}T09:05:00+07:00`);
    await recordSale({ ...none, minimal_frames: 1, method: "cash", note: "" }, STAFF);
    const { sales } = await pos();
    expect(sales.map((s) => [s.total, s.method])).toEqual([[60, "cash"], [160, "promptpay"]]);
  });

  it("refuse an empty sale", async () => {
    expect(await codeOf(recordSale({ ...none, method: "cash", note: "" }, STAFF))).toBe("empty");
  });

  it("can be voided once: the sale stops counting and its stock comes back", async () => {
    await addStock({ item: "minimal_frame", qty: 5, note: "" }, STAFF);
    const sale = await recordSale({ ...none, minimal_frames: 2, method: "cash", note: "" }, STAFF);
    expect((await left()).minimal_frame).toBe(3);
    await voidSale(sale.sale_id, STAFF);
    expect((await left()).minimal_frame).toBe(5);
    expect((await pos()).days[DAY].quick_cash).toBe(0);
    expect(await codeOf(voidSale(sale.sale_id, STAFF))).toBe("already_void");
  });
});

describe("test days", () => {
  it("leave out everything done on a rehearsal day: orders checked in, quick sales, deposits for its slots", async () => {
    sheet.addRow(TABS.settings, ["test_days", DAY, ""]);
    sheet.addRow(TABS.slots, ["2027-01-21", "10:00", "yes", "studio"]);
    await addStock({ item: "luxury_frame", qty: 10, note: "" }, STAFF);
    // A rehearsal customer with a deposit for a slot on the test day, checked in with a frame.
    const tom = await register(mail("Tom"), details("Tom"));
    await staffReserve(tom.id, DAY, "10:00", STAFF, true); // staff give the rehearsal slot, deposit paid
    await progress(tom.id, "arrive", STAFF);
    await saveOrder(tom.id, { all_prints: 1, free_prints: 1, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 229 }, STAFF);
    await recordSale({ ...none, luxury_frames: 1, method: "cash", note: "" }, STAFF);
    // A real deposit for the next day, approved on the test day, still counts.
    const ann = await register(mail("Ann"), details("Ann"));
    const real = await bookSlot(ann.id, "2027-01-21", "10:00", mail("Ann"));
    if (!real.ok) throw new Error(real.reason);
    await submitSlip(ann.id, JPEG);
    await approveClaim(real.claim.claim_id, STAFF);

    const p = await pos();
    expect(Object.keys(p.days)).not.toContain(DAY);
    expect(p.days[""]).toMatchObject({ deposits: { count: 1, amount: 150 }, booth_cash: 0, quick_cash: 0, total: 150 });
    expect(p.days[""].items.sessions).toBe(0);
    expect((await left()).luxury_frame).toBe(10);
  });
});

describe("the test day's own sales, for the Tests page", () => {
  it("count everything done on the test day, test accounts included", async () => {
    sheet.addRow(TABS.settings, ["test_days", DAY, ""]);
    const tom = await register(mail("Tom"), details("Tom"));
    await setTestAccount(tom.id, true, STAFF);
    await staffReserve(tom.id, DAY, "10:00", STAFF, true); // a rehearsal slot with its deposit
    await progress(tom.id, "arrive", STAFF);
    await saveOrder(tom.id, { all_prints: 1, free_prints: 1, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 229 }, STAFF);
    await recordSale({ ...none, minimal_frames: 1, method: "cash", note: "" }, STAFF);

    const p = await pos();
    expect(Object.keys(p.days)).not.toContain(DAY); // still not a sales day
    expect(p.test_sales[DAY]).toMatchObject({ deposits: { count: 1, amount: 150 }, booth_cash: 229, quick_cash: 60, total: 150 + 229 + 60 });
    expect(p.test_sales[DAY].items).toMatchObject({ sessions: 1, luxury_frames: 1, minimal_frames: 1 });
  });
});

describe("deposits by booth day", () => {
  it("count on the day of the slot the customer reserved, not the day staff approved them", async () => {
    sheet.addRow(TABS.slots, ["2027-01-21", "10:00", "yes", "studio"]);
    const bob = await register(mail("Bob"), details("Bob"));
    const held = await bookSlot(bob.id, "2027-01-21", "10:00", mail("Bob"));
    if (!held.ok) throw new Error(held.reason);
    await submitSlip(bob.id, JPEG);
    await approveClaim(held.claim.claim_id, STAFF); // approved on the 20th
    const days = (await pos()).days;
    expect(days[DAY].deposits).toEqual({ count: 0, amount: 0 });
    expect(days["2027-01-21"].deposits).toEqual({ count: 1, amount: 150 });
    expect(days[""].deposits).toEqual({ count: 1, amount: 150 });
  });
});

describe("the day's sales", () => {
  it("adds up deposits, payments at the booth, slips and quick sales, and the items sold", async () => {
    // Bob pays a deposit by slip; staff accept it today.
    const bob = await register(mail("Bob"), details("Bob"));
    const held = await bookSlot(bob.id, DAY, "10:00", mail("Bob"));
    if (!held.ok) throw new Error(held.reason);
    await submitSlip(bob.id, JPEG);
    await approveClaim(held.claim.claim_id, STAFF);
    // Ann pays 299 cash at the booth for her session, with a luxury frame (379, 80 still owed).
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    await saveOrder(ann.id, { all_prints: 1, free_prints: 1, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 299 }, STAFF);
    // A quick sale by PromptPay.
    await recordSale({ ...none, extra_prints: 2, method: "promptpay", note: "" }, STAFF);

    const day = (await pos()).days[DAY];
    expect(day.deposits).toEqual({ count: 1, amount: 150 });
    expect([day.booth_cash, day.booth_slip, day.quick_cash, day.quick_promptpay]).toEqual([299, 0, 0, 80]);
    expect(day.total).toBe(150 + 299 + 80);
    expect(day.items).toEqual({ sessions: 1, minimal_frames: 0, luxury_frames: 1, extra_prints: 2, free_prints: 1, external_prints: 0 });
    // Another day has nothing; "all days" has everything.
    expect((await pos()).days[""].total).toBe(529);
  });
});
