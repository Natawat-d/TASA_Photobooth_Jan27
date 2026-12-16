// Full-price days (the `full_price_days` setting): to book a slot on one, the customer pays the
// whole price by slip, the session and the add-ons they asked for, instead of the deposit. What a
// booking paid is kept on it (Bookings `deposit_amount`), so the booth takes off what was paid.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { approveClaim, bookSlot, progress, register, staffReserve, submitSlip } from "@/lib/service";
import { insertClaim, loadSnapshot, setSheetsApi } from "@/lib/store";
import { myView, onlyFullPriceAhead, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";
import { makeClaim } from "./factories";

const FULL = "2027-01-21"; // a full-price day
const NORMAL = "2027-01-20";
const STAFF = "staff@example.com";
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString("base64")}`;
const details = (name: string, luxury_frames = 1, extra_prints = 1) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames, extra_prints, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const claimOf = async (id: string) => (await fresh()).claims.filter((k) => k.customer_id === id).at(-1)!;
const customer = async (id: string) => (await fresh()).customers.find((c) => c.id === id)!;
// 299 studio + 1 luxury frame (80) + 1 extra print (40)
const FULL_PRICE = 299 + 80 + 40;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  const sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["deposit_amount", "150", ""]);
  sheet.addRow(TABS.settings, ["package_price", "299", ""]);
  sheet.addRow(TABS.settings, ["included_prints", "1", ""]);
  sheet.addRow(TABS.settings, ["full_price_days", FULL, ""]);
  for (const d of [NORMAL, FULL]) for (const t of ["08:30", "08:50"]) sheet.addRow(TABS.slots, [d, t, "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("full-price days", () => {
  it("asks for the whole price to hold a slot on a full-price day, the deposit on others", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await bookSlot(ann.id, FULL, "08:30", mail("Ann"));
    const b = myView(await fresh(), mail("Ann"), Date.now()).booking!;
    expect([b.pay_amount, b.full_price]).toEqual([FULL_PRICE, true]);

    const bo = await register(mail("Bo"), details("Bo"));
    await bookSlot(bo.id, NORMAL, "08:30", mail("Bo"));
    const n = myView(await fresh(), mail("Bo"), Date.now()).booking!;
    expect([n.pay_amount, n.full_price]).toEqual([150, false]);
  });

  it("keeps the amount from when the slip was sent, and takes it all off at the booth", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await bookSlot(ann.id, FULL, "08:30", mail("Ann"));
    await submitSlip(ann.id, JPEG);
    expect((await claimOf(ann.id)).deposit_amount).toBe(String(FULL_PRICE));
    // Asking for one more frame after paying does not change what was paid.
    await register(mail("Ann"), details("Ann", 2));
    await approveClaim((await claimOf(ann.id)).claim_id, STAFF);
    vi.setSystemTime(new Date(`${FULL}T08:25:00+07:00`));
    await progress(ann.id, "arrive", STAFF);
    expect((await customer(ann.id)).balance_due).toBe(80); // only the frame added after paying
  });

  it("a slip sent before the day became full-price counts as the deposit it was", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await insertClaim(makeClaim({ claim_id: "B-old", customer_id: ann.id, customer_name: "Ann", customer_email: mail("Ann"), date: FULL, time: "08:50", status: "submitted", hold_until: "", slip_id: "S-1" }));
    await approveClaim("B-old", STAFF);
    expect((await claimOf(ann.id)).deposit_amount).toBe("150");
    vi.setSystemTime(new Date(`${FULL}T08:45:00+07:00`));
    await progress(ann.id, "arrive", STAFF);
    expect((await customer(ann.id)).balance_due).toBe(FULL_PRICE - 150);
  });

  it("staff marking it paid when giving the slot keep the full price on it", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, FULL, "08:30", STAFF, true);
    expect((await claimOf(ann.id)).deposit_amount).toBe(String(FULL_PRICE));
    const card = staffView(await fresh(), Date.now()).customers.find((c) => c.id === ann.id)!;
    expect(card.balance.deposit).toBe(FULL_PRICE);
    expect(card.balance.due).toBe(0);
  });

  it("moving a paid booking keeps what was paid", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, NORMAL, "08:30", STAFF, true); // paid the 150 deposit
    await staffReserve(ann.id, FULL, "08:50", STAFF, false); // moved to the full-price day
    expect((await claimOf(ann.id)).deposit_amount).toBe("150");
  });

  it("the day's money counts what each booking paid", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, FULL, "08:30", STAFF, true);
    const bo = await register(mail("Bo"), details("Bo"));
    await staffReserve(bo.id, NORMAL, "08:30", STAFF, true);
    const days = staffView(await fresh(), Date.now()).pos.days;
    expect(days[FULL].deposits).toEqual({ count: 1, amount: FULL_PRICE });
    expect(days[NORMAL].deposits).toEqual({ count: 1, amount: 150 });
  });
});

describe("when every day left is a full-price day", () => {
  it("says so only once no deposit day can be booked any more", async () => {
    expect(onlyFullPriceAhead(await fresh(), Date.now())).toBe(false); // 20 Jan can still be booked
    vi.setSystemTime(new Date(`${NORMAL}T09:00:00+07:00`)); // 20 Jan's slots have started
    expect(onlyFullPriceAhead(await fresh(), Date.now())).toBe(true);
    const ann = await register(mail("Ann"), details("Ann"));
    expect(myView(await fresh(), mail("Ann"), Date.now()).only_full_price).toBe(true);
    void ann;
  });

  it("is false when no day is left at all, or a closed deposit day is all that differs", async () => {
    vi.setSystemTime(new Date(`${FULL}T09:00:00+07:00`)); // everything has started
    expect(onlyFullPriceAhead(await fresh(), Date.now())).toBe(false);
    const sheet = new FakeSheets();
    sheet.addRow(TABS.settings, ["full_price_days", FULL, ""]);
    sheet.addRow(TABS.slots, [NORMAL, "10:00", "no", "studio"]); // closed: students cannot book it
    sheet.addRow(TABS.slots, [FULL, "10:00", "yes", "studio"]);
    setSheetsApi(sheet);
    vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
    expect(onlyFullPriceAhead(await fresh(), Date.now())).toBe(true);
  });
});

describe("slots added later", () => {
  it("staff see them in time order, though they sit at the bottom of the Slots tab", async () => {
    const sheet = new FakeSheets();
    for (const t of ["08:30", "08:50", "07:30", "08:00"]) sheet.addRow(TABS.slots, [FULL, t, "yes", "studio"]);
    setSheetsApi(sheet);
    const times = staffView(await fresh(), Date.now()).slots.map((s) => s.time);
    expect(times).toEqual(["07:30", "08:00", "08:30", "08:50"]);
  });
});
