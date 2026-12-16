// A customer moves their own booking to the other session (studio <-> outdoor) at the same day
// and time, from their page, whatever its state before check-in: held, slip sent or confirmed.
// What they paid, their reference number and their Early Bird stay with the booking.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { bookSlot, progress, register, staffReserve, submitSlip, switchSession } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { myView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const FULL = "2027-01-21"; // a full-price day
const STAFF = "staff@example.com";
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString("base64")}`;
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const liveOf = async (id: string) => (await fresh()).claims.filter((k) => k.customer_id === id && !["released", "lost"].includes(k.status)).at(-1)!;
let sheet: FakeSheets;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  sheet = new FakeSheets();
  for (const [k, v] of [["package_price", "299"], ["deposit_amount", "150"], ["outdoor_open", "yes"], ["outdoor_price", "599"], ["outdoor_deposit", "150"], ["full_price_days", FULL]]) {
    sheet.addRow(TABS.settings, [k, v, ""]);
  }
  for (const d of [DAY, FULL]) for (const p of ["studio", "outdoor"]) for (const t of ["08:30", "08:50"]) sheet.addRow(TABS.slots, [d, t, "yes", p]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("switching session from the customer page", () => {
  it("moves a confirmed, paid booking to the outdoor session at the same time, keeping the payment and the reference", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    const before = await liveOf(ann.id);
    const r = await switchSession(ann.id, mail("Ann"));
    expect(r.ok).toBe(true);
    const after = await liveOf(ann.id);
    expect([after.product, after.date, after.time, after.status]).toEqual(["outdoor", DAY, "08:30", "confirmed"]);
    expect([after.ref_no, after.deposit_at, after.deposit_amount]).toEqual([before.ref_no, before.deposit_at, before.deposit_amount]);
    // The studio slot is free again: someone else can take it.
    const bo = await register(mail("Bo"), details("Bo"));
    expect((await bookSlot(bo.id, DAY, "08:30", mail("Bo"), { product: "studio" })).ok).toBe(true);
    // And it is written down for staff.
    expect(sheet.tabRows(TABS.log).some((row) => row.includes("session_change"))).toBe(true);
  });

  it("switches back the other way too", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true, "outdoor");
    expect((await switchSession(ann.id, mail("Ann"))).ok).toBe(true);
    expect((await liveOf(ann.id)).product).toBe("studio");
  });

  it("keeps a sent slip waiting for the check", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    await submitSlip(ann.id, JPEG);
    const slip = (await liveOf(ann.id)).slip_id;
    expect((await switchSession(ann.id, mail("Ann"))).ok).toBe(true);
    const after = await liveOf(ann.id);
    expect([after.product, after.status, after.slip_id]).toEqual(["outdoor", "submitted", slip]);
  });

  it("a held slot keeps the time left to pay; it does not start again", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    const hold = (await liveOf(ann.id)).hold_until;
    vi.setSystemTime(new Date("2027-01-10T10:10:00+07:00"));
    expect((await switchSession(ann.id, mail("Ann"))).ok).toBe(true);
    const after = await liveOf(ann.id);
    expect([after.product, after.status, after.hold_until]).toEqual(["outdoor", "held", hold]);
  });

  it("is refused when the other session is taken at that time, and the booking stays", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    const bo = await register(mail("Bo"), details("Bo"));
    await staffReserve(bo.id, DAY, "08:30", STAFF, true, "outdoor");
    expect(await switchSession(ann.id, mail("Ann"))).toEqual({ ok: false, reason: "taken" });
    expect((await liveOf(ann.id)).product).toBe("studio");
  });

  it("is refused once they are checked in, after the slot has started, or with no booking", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    expect(await switchSession(ann.id, mail("Ann"))).toEqual({ ok: false, reason: "no_booking" });
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    vi.setSystemTime(new Date(`${DAY}T08:25:00+07:00`));
    await progress(ann.id, "arrive", STAFF);
    expect(await switchSession(ann.id, mail("Ann"))).toEqual({ ok: false, reason: "checked_in" });

    const bo = await register(mail("Bo"), details("Bo"));
    await staffReserve(bo.id, DAY, "08:50", STAFF, true);
    vi.setSystemTime(new Date(`${DAY}T08:51:00+07:00`));
    expect(await switchSession(bo.id, mail("Bo"))).toEqual({ ok: false, reason: "closed" });
  });

  it("is refused when the outdoor session is not on offer", async () => {
    sheet.tabs.get(TABS.settings)!.find((r) => r[0] === "outdoor_open")![1] = "no";
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    expect(await switchSession(ann.id, mail("Ann"))).toEqual({ ok: false, reason: "closed" });
  });

  it("on a full-price day, paying the outdoor price and moving to the cheaper studio is left to staff", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, FULL, "08:30", STAFF, true, "outdoor"); // paid 599
    expect(await switchSession(ann.id, mail("Ann"))).toEqual({ ok: false, reason: "overpaid" });
    // The other way is fine: the difference is paid at the booth.
    const bo = await register(mail("Bo"), details("Bo"));
    await staffReserve(bo.id, FULL, "08:50", STAFF, true); // paid 299
    expect((await switchSession(bo.id, mail("Bo"))).ok).toBe(true);
    expect((await liveOf(bo.id)).deposit_amount).toBe("299");
    expect(myView(await fresh(), mail("Bo"), Date.now()).booking!.product).toBe("outdoor");
  });
});
