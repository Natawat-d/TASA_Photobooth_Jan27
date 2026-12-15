// At check-in the session's order is opened by itself, so the customer's phone shows what to
// pay at the Payment station, with the QR. Staff can still change the order.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { approveClaim, bookSlot, progress, register, saveOrder, submitOrderSlip, submitSlip } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { myView, passView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1), 0xff, 0xd9]).toString("base64")}`;
let sheet: FakeSheets;
const details = (name: string, add: Partial<{ luxury_frames: number; extra_prints: number }> = {}) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "", ...add,
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${DAY}T09:00:00+07:00`));
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["deposit_amount", "150", ""]);
  sheet.addRow(TABS.slots, [DAY, "10:00", "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("check-in opens the order", () => {
  it("from what they asked for: the phone shows the whole amount to pay", async () => {
    const ann = await register(mail("Ann"), details("Ann", { luxury_frames: 1 }));
    await progress(ann.id, "arrive", STAFF);
    const seen = staffView(await fresh(), Date.now()).customers.find((c) => c.id === ann.id)!;
    expect(seen.order_saved_at).not.toBe("");
    expect([seen.order.luxury_frames, seen.balance_due, seen.balance_paid]).toEqual([1, 379, 0]);
    expect(myView(await fresh(), mail("Ann"), Date.now()).payment).toMatchObject({ saved: true, due: 379, owed: 379 });
    // The pass carries it too, so the guide can show the QR.
    expect(passView(await fresh(), ann.pass_code, Date.now())).toMatchObject({ owed: 379, order_slip: "" });
    // And they can pay it by slip at once.
    await submitOrderSlip(ann.id, JPEG);
    expect(passView(await fresh(), ann.pass_code, Date.now())?.order_slip).toBe("waiting");
  });

  it("takes off a deposit that was paid", async () => {
    const bob = await register(mail("Bob"), details("Bob"));
    const held = await bookSlot(bob.id, DAY, "10:00", mail("Bob"));
    if (!held.ok) throw new Error(held.reason);
    await submitSlip(bob.id, JPEG);
    await approveClaim(held.claim.claim_id, STAFF);
    await progress(bob.id, "arrive", STAFF);
    expect(myView(await fresh(), mail("Bob"), Date.now()).payment).toMatchObject({ due: 149, owed: 149 });
  });

  it("leaves an order staff already saved as it is", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await saveOrder(ann.id, { all_prints: 3, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 0 }, STAFF);
    await progress(ann.id, "arrive", STAFF);
    expect(staffView(await fresh(), Date.now()).customers.find((c) => c.id === ann.id)?.balance_due).toBe(379);
  });
});

describe("the deposit on the pass", () => {
  it("is asked for while the slot is held, with the amount, and gone once the slip is sent", async () => {
    const bob = await register(mail("Bob"), details("Bob"));
    const held = await bookSlot(bob.id, DAY, "10:00", mail("Bob"));
    if (!held.ok) throw new Error(held.reason);
    expect(passView(await fresh(), bob.pass_code, Date.now())?.deposit_due).toBe(150);
    await submitSlip(bob.id, JPEG);
    expect(passView(await fresh(), bob.pass_code, Date.now())?.deposit_due).toBe(0);
  });

  it("is not asked for when there is no held slot", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    expect(passView(await fresh(), ann.pass_code, Date.now())?.deposit_due).toBe(0);
  });
});
