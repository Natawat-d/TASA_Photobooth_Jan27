// A slot staff give is the person's at once. Without the "deposit is already paid" box it is
// booked with no deposit, like a walk-in: nothing comes off the price, there is no Early Bird,
// and the student is not asked to pay a deposit for it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { ServiceError, approveClaim, bookSlot, register, saveOrder, staffReserve, submitSlip } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { myView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const REF = /^TS-\d{6}$/;
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1), 0xff, 0xd9]).toString("base64")}`;

let sheet: FakeSheets;
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const staffSees = async (id: string) => staffView(await fresh(), Date.now()).customers.find((c) => c.id === id)!;
const theySee = async (name: string) => myView(await fresh(), mail(name), Date.now());
const codeOf = async (p: Promise<unknown>) => p.then(() => "no error", (e) => (e instanceof ServiceError ? e.code : `other: ${e}`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["deposit_amount", "150", ""]);
  sheet.addRow(TABS.settings, ["early_bird_cutoff", "2027-01-15T23:59:59+07:00", ""]);
  for (const time of ["08:30", "08:50"]) sheet.addRow(TABS.slots, [DAY, time, "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("a slot staff give without the deposit", () => {
  it("is booked at once with no deposit: full price, no Early Bird, no hold to run out", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, false);
    const seen = await staffSees(ann.id);
    expect(seen.status).toBe("confirmed");
    expect(seen.booking).toMatchObject({ time: "08:30", status: "confirmed", deposit_paid: false, hold_until: "" });
    expect(seen.booking?.ref_no).toMatch(REF);
    expect(seen.early_bird).toBe(false);
    expect([seen.balance.deposit, seen.balance.due]).toEqual([0, 299]);

    const mine = await theySee("Ann");
    expect(mine.booking?.deposit_paid).toBe(false);
    expect([mine.estimate?.deposit, mine.estimate?.due]).toEqual([0, 299]);
    // They are not asked for a deposit slip for it.
    expect(await codeOf(submitSlip(ann.id, JPEG))).toBe("locked");
  });

  it("charges the whole price when the order is saved", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, false);
    await saveOrder(ann.id, { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 0 }, STAFF);
    expect((await staffSees(ann.id)).balance_due).toBe(299);
  });

  it("turns a slot the student held themselves into a booking with no deposit", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const held = await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    if (!held.ok) throw new Error(held.reason);
    await staffReserve(ann.id, DAY, "08:30", STAFF, false);
    expect((await staffSees(ann.id)).booking).toMatchObject({ status: "confirmed", deposit_paid: false });
  });
});

describe("a slot staff give with the deposit box ticked", () => {
  it("counts the deposit: it comes off the price and brings Early Bird", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    const seen = await staffSees(ann.id);
    expect(seen.booking).toMatchObject({ status: "confirmed", deposit_paid: true });
    expect([seen.balance.deposit, seen.balance.due, seen.early_bird]).toEqual([150, 149, true]);
  });
});

describe("staff moving a booking", () => {
  it("keeps a slip that is waiting to be checked", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    await submitSlip(ann.id, JPEG);
    await staffReserve(ann.id, DAY, "08:50", STAFF, false);
    expect((await staffSees(ann.id)).booking).toMatchObject({ time: "08:50", status: "submitted" });
  });

  it("keeps a deposit already accepted", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const held = await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    if (!held.ok) throw new Error(held.reason);
    await submitSlip(ann.id, JPEG);
    await approveClaim(held.claim.claim_id, STAFF);
    await staffReserve(ann.id, DAY, "08:50", STAFF, false);
    expect((await staffSees(ann.id)).booking).toMatchObject({ time: "08:50", status: "confirmed", deposit_paid: true });
  });
});
