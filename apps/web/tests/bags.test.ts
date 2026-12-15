// Bag drop-off: a registered customer asks to leave bags (one price a bag), pays by PromptPay and
// sends the slip, staff confirm it and the drop-off gets its number (BG-001). Staff note when
// the bags are left (with a picture of them if they can) and when they are given back. TASA
// takes no responsibility for damage or loss.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { ServiceError, bagAction, cancelOwnBag, nextRound, progress, register, requestBag, saveOrder, setTestAccount, submitBagSlip } from "@/lib/service";
import { SlipError } from "@/lib/slips";
import { loadSnapshot, readSlip, setSheetsApi } from "@/lib/store";
import { myView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const STAFF = "staff@example.com";
const DAY = "2027-01-20";
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1), 0xff, 0xd9]).toString("base64")}`;

let sheet: FakeSheets;
const at = (hhmm: string, day = DAY) => vi.setSystemTime(new Date(`${day}T${hhmm}:00+07:00`));
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const mine = async (name: string) => myView(await fresh(), mail(name), Date.now()).bag!;
const staffBags = async () => staffView(await fresh(), Date.now()).bags;
const codeOf = async (p: Promise<unknown>) => p.then(() => "no error", (e) => (e instanceof ServiceError ? e.code : `other: ${e}`));
const phone = "081 234 5678";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("09:00");
  sheet = new FakeSheets();
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("bag drop-off", () => {
  it("goes: request → slip → staff confirm → reference number → bags left → bags given back", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const before = await mine("Ann");
    expect(before).toMatchObject({ open: true, price: 50, phone: "+66812345678", current: null, can_request: true });
    expect(before.disclaimer).toMatch(/not responsible/i);

    const bag = await requestBag(ann.id, { bags: 3, phone });
    expect(bag).toMatchObject({ name: "Ann", phone, bags: 3, total: 150, status: "requested", ref_no: "" });
    expect((await mine("Ann")).current).toMatchObject({ stage: "requested", bags: 3, total: 150, ref_no: "" });
    expect((await mine("Ann")).can_request).toBe(false);

    at("09:05");
    await submitBagSlip(ann.id, JPEG);
    expect((await mine("Ann")).current?.stage).toBe("waiting");
    expect(staffView(await fresh(), Date.now()).bags_waiting).toBe(1);
    const waiting = (await staffBags())[0];
    expect(waiting.slip_id).not.toBe("");

    at("09:06");
    const paid = await bagAction(bag.bag_id, { action: "approve", slip_id: waiting.slip_id }, STAFF);
    expect(paid).toMatchObject({ status: "paid", method: "promptpay", ref_no: "BG-001", decided_by: STAFF });
    expect((await mine("Ann")).current).toMatchObject({ stage: "paid", ref_no: "BG-001" });
    expect(staffView(await fresh(), Date.now()).bags_waiting).toBe(0);

    at("09:10");
    await bagAction(bag.bag_id, { action: "received", photo: JPEG }, STAFF);
    expect((await mine("Ann")).current).toMatchObject({ stage: "held", dropped_at: "2027-01-20T09:10:00+07:00" });
    // Staff see the picture they took of the bags; the customer's page does not carry it.
    const held = (await staffBags())[0];
    expect(held.photo_id).not.toBe("");
    expect((await readSlip(held.photo_id))?.equals(Buffer.from(JPEG.split(",")[1], "base64"))).toBe(true);
    expect((await mine("Ann")).current).not.toHaveProperty("photo_id");

    at("11:40");
    await bagAction(bag.bag_id, { action: "returned" }, STAFF);
    const after = await mine("Ann");
    expect(after.current).toBeNull();
    expect(after.returned[0]).toMatchObject({ ref_no: "BG-001", returned_at: "2027-01-20T11:40:00+07:00" });
    // Once the bags are back, they can leave bags again.
    expect(after.can_request).toBe(true);
  });

  it("asks for a new slip when staff reject one, and says why", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const bag = await requestBag(ann.id, { bags: 1, phone });
    await submitBagSlip(ann.id, JPEG);
    const slip = (await staffBags())[0].slip_id;
    await bagAction(bag.bag_id, { action: "reject", slip_id: slip, reason: "Wrong amount" }, STAFF);
    expect((await mine("Ann")).current).toMatchObject({ stage: "rejected", reason: "Wrong amount" });

    await submitBagSlip(ann.id, JPEG);
    const again = (await staffBags())[0];
    expect([again.stage, again.reason]).toEqual(["waiting", ""]);
    // A slip that was replaced cannot be approved any more.
    expect(await codeOf(bagAction(bag.bag_id, { action: "approve", slip_id: slip }, STAFF))).toBe("slip_changed");
    await bagAction(bag.bag_id, { action: "approve", slip_id: again.slip_id }, STAFF);
    expect((await mine("Ann")).current?.ref_no).toBe("BG-001");
  });

  it("lets staff take cash instead of a slip", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const bag = await requestBag(ann.id, { bags: 1, phone });
    const paid = await bagAction(bag.bag_id, { action: "cash" }, STAFF);
    expect(paid).toMatchObject({ status: "paid", method: "cash", ref_no: "BG-001", total: 50 });
  });

  it("does not note bags as left before they are paid, nor as given back before they are left", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const bag = await requestBag(ann.id, { bags: 1, phone });
    expect(await codeOf(bagAction(bag.bag_id, { action: "received" }, STAFF))).toBe("not_paid");
    await bagAction(bag.bag_id, { action: "cash" }, STAFF);
    expect(await codeOf(bagAction(bag.bag_id, { action: "returned" }, STAFF))).toBe("not_left");
  });

  it("keeps one open drop-off per person, from any of their sessions", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await requestBag(ann.id, { bags: 1, phone });
    expect(await codeOf(requestBag(ann.id, { bags: 1, phone }))).toBe("bag_open");

    // Ann comes for a second session: the drop-off is still hers, on her page.
    for (const action of ["arrive", "start", "done"] as const) await progress(ann.id, action, STAFF);
    await saveOrder(ann.id, { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 299 }, STAFF);
    const two = await nextRound(ann.id, STAFF);
    expect((await mine("Ann")).current?.stage).toBe("requested");
    expect(await codeOf(requestBag(two.id, { bags: 1, phone }))).toBe("bag_open");
    expect((await staffBags()).map((b) => b.customer_id)).toEqual([ann.id]);
  });

  it("lets the customer cancel before paying, but not once it is paid", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await requestBag(ann.id, { bags: 1, phone });
    await cancelOwnBag(ann.id);
    expect((await mine("Ann")).current).toBeNull();
    expect((await staffBags())[0].stage).toBe("cancelled");

    const bag = await requestBag(ann.id, { bags: 1, phone });
    await bagAction(bag.bag_id, { action: "cash" }, STAFF);
    expect(await codeOf(cancelOwnBag(ann.id))).toBe("paid");
  });

  it("refuses a drop-off with no bags, too many, no phone, or while the service is off", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    expect(await codeOf(requestBag(ann.id, { bags: 0, phone }))).toBe("invalid");
    expect(await codeOf(requestBag(ann.id, { bags: 11, phone }))).toBe("invalid");
    expect(await codeOf(requestBag(ann.id, { bags: 1, phone: " " }))).toBe("invalid");
    sheet.addRow(TABS.settings, ["bag_open", "no", ""]);
    expect(await codeOf(requestBag(ann.id, { bags: 1, phone }))).toBe("closed");
    expect(await mine("Ann")).toMatchObject({ open: false, can_request: false });
  });

  it("takes its price from the Settings tab", async () => {
    sheet.addRow(TABS.settings, ["bag_price", "40", ""]);
    const ann = await register(mail("Ann"), details("Ann"));
    expect((await requestBag(ann.id, { bags: 2, phone })).total).toBe(80);
    expect((await mine("Ann")).price).toBe(40);
  });

  it("gives each drop-off its own number", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const bob = await register(mail("Bob"), details("Bob"));
    const a = await requestBag(ann.id, { bags: 1, phone });
    const b = await requestBag(bob.id, { bags: 1, phone });
    // Paid in the other order: the numbers stay apart.
    expect((await bagAction(b.bag_id, { action: "cash" }, STAFF)).ref_no).toBe("BG-002");
    expect((await bagAction(a.bag_id, { action: "cash" }, STAFF)).ref_no).toBe("BG-001");
  });

  it("counts paid drop-offs in the day's sales; not cancelled ones, nor test accounts'", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const bob = await register(mail("Bob"), details("Bob"));
    const cat = await register(mail("Cat"), details("Cat"));
    await setTestAccount(cat.id, true, STAFF);
    const a = await requestBag(ann.id, { bags: 2, phone });
    await bagAction(a.bag_id, { action: "cash" }, STAFF);
    const b = await requestBag(bob.id, { bags: 1, phone });
    await submitBagSlip(bob.id, JPEG);
    await bagAction(b.bag_id, { action: "approve", slip_id: (await staffBags()).find((x) => x.bag_id === b.bag_id)!.slip_id }, STAFF);
    const c = await requestBag(cat.id, { bags: 2, phone });
    await bagAction(c.bag_id, { action: "cash" }, STAFF);
    const gone = await requestBag(ann.id, { bags: 1, phone }).catch(() => null); // Ann's first is still open
    expect(gone).toBeNull();

    const day = staffView(await fresh(), Date.now()).pos.days[DAY];
    expect(day.bags).toEqual({ count: 3, amount: 150, cash: 100, promptpay: 50 });
    expect(day.total).toBe(150);

    // Staff cancel Bob's: it no longer counts.
    await bagAction(b.bag_id, { action: "cancel" }, STAFF);
    expect(staffView(await fresh(), Date.now()).pos.days[DAY].bags).toEqual({ count: 2, amount: 100, cash: 100, promptpay: 0 });
  });

  it("takes a picture of the bags only if staff have one, and lets them add or change it while the bags are here", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const bag = await requestBag(ann.id, { bags: 1, phone });
    // Not before the bags are left with us.
    expect(await codeOf(bagAction(bag.bag_id, { action: "photo", photo: JPEG }, STAFF))).toBe("not_left");
    await bagAction(bag.bag_id, { action: "cash" }, STAFF);
    expect(await codeOf(bagAction(bag.bag_id, { action: "photo", photo: JPEG }, STAFF))).toBe("not_left");

    // Left without a picture: fine.
    await bagAction(bag.bag_id, { action: "received" }, STAFF);
    expect((await staffBags())[0]).toMatchObject({ stage: "held", photo_id: "" });

    // Added later, then changed: the new one replaces it.
    const slipsBefore = (await fresh()).slipCounts.get(ann.id) ?? 0;
    await bagAction(bag.bag_id, { action: "photo", photo: JPEG }, STAFF);
    const first = (await staffBags())[0].photo_id;
    expect(first).not.toBe("");
    await bagAction(bag.bag_id, { action: "photo", photo: JPEG }, STAFF);
    const second = (await staffBags())[0].photo_id;
    expect(second).not.toBe(first);
    // A staff picture is not one of the customer's slips: it never uses up their slip limit.
    expect((await fresh()).slipCounts.get(ann.id) ?? 0).toBe(slipsBefore);

    // Once the bags are given back, the picture stays but cannot be changed.
    await bagAction(bag.bag_id, { action: "returned" }, STAFF);
    expect(await codeOf(bagAction(bag.bag_id, { action: "photo", photo: JPEG }, STAFF))).toBe("closed");
    expect((await staffBags())[0].photo_id).toBe(second);
  });

  it("refuses a picture that is not a JPEG, and then notes nothing", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const bag = await requestBag(ann.id, { bags: 1, phone });
    await bagAction(bag.bag_id, { action: "cash" }, STAFF);
    await expect(bagAction(bag.bag_id, { action: "received", photo: "data:image/png;base64,iVBORw0KGgo=" }, STAFF)).rejects.toBeInstanceOf(SlipError);
    expect((await staffBags())[0]).toMatchObject({ stage: "paid", dropped_at: "", photo_id: "" });
  });
});
