// What staff save at the booth is what the customer sees, and the rest of the money can be paid
// by PromptPay: the customer sends a slip, staff check it like a deposit slip.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { owedOf, paidOf } from "@/lib/orderPay";
import { TABS } from "@/lib/schema";
import {
  MAX_SLIPS_PER_CUSTOMER,
  ServiceError,
  addWalkIn,
  approveClaim,
  bookSlot,
  decideOrderSlip,
  register,
  saveOrder,
  submitOrderSlip,
  submitSlip,
} from "@/lib/service";
import { collectedOn, countByFilter, paymentOf } from "@/lib/staffList";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import type { Order } from "@/lib/types";
import { myView, passView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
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

/** The studio package with its one free print, and whatever is added. */
const order = (add: Partial<Order> = {}): Order => ({ all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, ...add });
const save = (id: string, add: Partial<Order> = {}, paid = 0) => saveOrder(id, { ...order(add), note: "", balance_paid: paid }, STAFF);

/** A student with an approved deposit on a studio slot: they owe 299 − 150 = 149 at the booth. */
async function booked(name: string) {
  const c = await register(mail(name), details(name));
  const b = await bookSlot(c.id, DAY, "08:30", mail(name));
  if (!b.ok) throw new Error(b.reason);
  await submitSlip(c.id, JPEG);
  await approveClaim(b.claim.claim_id, STAFF);
  return c;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["deposit_amount", "150", ""]); // as at hand-over: 299 − 150 = 149 at the booth
  sheet.addRow(TABS.slots, [DAY, "08:30", "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("the customer's page", () => {
  it("shows what they asked for until staff save an order, then the saved order", async () => {
    const ann = await booked("Ann");
    let view = await theySee("Ann");
    expect(view.payment).toMatchObject({ saved: false, owed: 0 });
    expect(view.estimate?.lines.map((l) => l.label)).toEqual(["Package"]);

    await save(ann.id, { luxury_frames: 1 });
    view = await theySee("Ann");
    expect(view.estimate?.lines.map((l) => l.label)).toEqual(["Package", "Luxury frames"]);
    expect(view.payment).toMatchObject({ saved: true, due: 229, paid: 0, owed: 229, slip: "" });
  });

  it("counts what was paid at the booth", async () => {
    const ann = await booked("Ann");
    await save(ann.id, { luxury_frames: 1 }, 100);
    expect((await theySee("Ann")).payment).toMatchObject({ due: 229, paid: 100, owed: 129 });
  });

  it("is on the pass too", async () => {
    const ann = await booked("Ann");
    await save(ann.id, { luxury_frames: 1 });
    expect(passView(await fresh(), ann.pass_code, Date.now())).toMatchObject({ owed: 229, order_slip: "" });
  });
});

describe("paying the rest by slip", () => {
  it("waits for staff, for the amount owed when it was sent", async () => {
    const ann = await booked("Ann");
    await save(ann.id, { luxury_frames: 1 });
    await submitOrderSlip(ann.id, JPEG);

    expect((await theySee("Ann")).payment).toMatchObject({ owed: 229, slip: "waiting", slip_amount: 229 });
    const seen = await staffSees(ann.id);
    expect(seen).toMatchObject({ pay_status: "waiting", pay_amount: 229 });
    expect(seen.pay_slip_id).toMatch(/^P-/);
    expect(staffView(await fresh(), Date.now()).slips_waiting).toBe(1);
    expect(countByFilter(staffView(await fresh(), Date.now()).customers).slips).toBe(1);
    expect(passView(await fresh(), ann.pass_code, Date.now())).toMatchObject({ order_slip: "waiting" });
  });

  it("is refused when nothing is owed", async () => {
    const ann = await booked("Ann");
    expect(await codeOf(submitOrderSlip(ann.id, JPEG))).toBe("nothing_owed"); // no order saved yet
    await save(ann.id, {}, 149);
    expect(await codeOf(submitOrderSlip(ann.id, JPEG))).toBe("nothing_owed");
  });

  it("is refused while the deposit is not in", async () => {
    const bob = await register(mail("Bob"), details("Bob"));
    const b = await bookSlot(bob.id, DAY, "08:30", mail("Bob"));
    if (!b.ok) throw new Error(b.reason);
    await save(bob.id);
    expect(await codeOf(submitOrderSlip(bob.id, JPEG))).toBe("deposit_first");
  });

  it("works for a walk-in without a slot", async () => {
    const walk = await addWalkIn({ ...details("Walk"), email: mail("Walk") }, STAFF);
    await save(walk.id);
    await submitOrderSlip(walk.id, JPEG);
    expect((await staffSees(walk.id)).pay_amount).toBe(299);
  });

  it("counts toward the limit of slips one person may send", async () => {
    const ann = await booked("Ann"); // one deposit slip
    await save(ann.id, { luxury_frames: 1 });
    for (let i = 1; i < MAX_SLIPS_PER_CUSTOMER; i++) await submitOrderSlip(ann.id, JPEG);
    expect(await codeOf(submitOrderSlip(ann.id, JPEG))).toBe("too_many");
  });
});

describe("staff decide on the slip", () => {
  it("approving it counts the money and leaves nothing owed", async () => {
    const ann = await booked("Ann");
    await save(ann.id, { luxury_frames: 1 });
    await submitOrderSlip(ann.id, JPEG);
    const slipId = (await staffSees(ann.id)).pay_slip_id;

    vi.setSystemTime(new Date("2027-01-20T09:00:00+07:00"));
    await decideOrderSlip(ann.id, slipId, "approve", "", STAFF);
    const seen = await staffSees(ann.id);
    expect(seen).toMatchObject({ pay_status: "approved", paid_transfer: 229, balance_paid: 0, pay_decided_by: STAFF });
    expect(paymentOf(seen)).toEqual({ state: "paid", owed: 0 });
    expect(seen.paid_at.slice(0, 10)).toBe("2027-01-20");
    expect(collectedOn([seen], "2027-01-20")).toEqual({ amount: 229, people: 1 });
    expect((await theySee("Ann")).payment).toMatchObject({ owed: 0, paid: 229, slip: "approved" });
    expect(staffView(await fresh(), Date.now()).slips_waiting).toBe(0);
  });

  it("rejecting it keeps the amount owed and tells the customer why; a new slip can follow", async () => {
    const ann = await booked("Ann");
    await save(ann.id, { luxury_frames: 1 });
    await submitOrderSlip(ann.id, JPEG);
    await decideOrderSlip(ann.id, (await staffSees(ann.id)).pay_slip_id, "reject", "The amount is wrong.", STAFF);

    expect((await theySee("Ann")).payment).toMatchObject({ owed: 229, slip: "rejected", reason: "The amount is wrong." });
    expect((await staffSees(ann.id)).paid_transfer).toBe(0);
    await submitOrderSlip(ann.id, JPEG);
    expect((await theySee("Ann")).payment).toMatchObject({ slip: "waiting", reason: "" });
  });

  it("refuses a slip that was replaced or already decided", async () => {
    const ann = await booked("Ann");
    await save(ann.id, { luxury_frames: 1 });
    await submitOrderSlip(ann.id, JPEG);
    const first = (await staffSees(ann.id)).pay_slip_id;
    await submitOrderSlip(ann.id, JPEG); // a clearer picture
    expect(await codeOf(decideOrderSlip(ann.id, first, "approve", "", STAFF))).toBe("slip_changed");

    const second = (await staffSees(ann.id)).pay_slip_id;
    await decideOrderSlip(ann.id, second, "approve", "", STAFF);
    expect(await codeOf(decideOrderSlip(ann.id, second, "approve", "", STAFF))).toBe("slip_changed");
    expect((await staffSees(ann.id)).paid_transfer).toBe(229);
  });
});

describe("changing the order after a transfer", () => {
  it("keeps the transfer: only what was added is owed", async () => {
    const ann = await booked("Ann");
    await save(ann.id, { luxury_frames: 1 });
    await submitOrderSlip(ann.id, JPEG);
    await decideOrderSlip(ann.id, (await staffSees(ann.id)).pay_slip_id, "approve", "", STAFF);

    await save(ann.id, { luxury_frames: 1, all_prints: 2 }); // one more print, 40 ฿; nothing typed as paid at the booth
    const seen = await staffSees(ann.id);
    expect(seen.paid_transfer).toBe(229);
    expect(seen.paid_at).not.toBe("");
    expect(paymentOf(seen)).toEqual({ state: "part", owed: 40 });
    expect((await theySee("Ann")).payment).toMatchObject({ due: 269, paid: 229, owed: 40, slip: "approved" });
  });
});

describe("paidOf and owedOf", () => {
  it("add the booth money and the transfers, and owe nothing before an order is saved", () => {
    const c = { order_saved_at: "2027-01-20T09:00:00+07:00", balance_due: 229, balance_paid: 100, paid_transfer: 50 };
    expect(paidOf(c)).toBe(150);
    expect(owedOf(c)).toBe(79);
    expect(owedOf({ ...c, order_saved_at: "" })).toBe(0);
    expect(owedOf({ ...c, balance_paid: 300 })).toBe(0);
  });
});
