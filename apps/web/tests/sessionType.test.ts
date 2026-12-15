// Starting another session, the customer (or staff) chooses which: the studio (indoor) or the
// outdoor session. A session without a slot goes by that choice: its price, its camera, its pass.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { ServiceError, addStation, bookSlot, nextRound, progress, register, saveOrder, startOwnRound } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { myView, passView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const STAFF = "staff@example.com";
const DAY = "2027-01-20";
let sheet: FakeSheets;
const at = (hhmm: string) => vi.setSystemTime(new Date(`${DAY}T${hhmm}:00+07:00`));
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const codeOf = async (p: Promise<unknown>) => p.then(() => "no error", (e) => (e instanceof ServiceError ? e.code : `other: ${e}`));

/** Registers, checks in, shoots, finishes and pays one studio session. */
async function settled(name: string) {
  const c = await register(mail(name), details(name));
  for (const action of ["arrive", "start", "done"] as const) await progress(c.id, action, STAFF);
  await saveOrder(c.id, { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 299 }, STAFF);
  return c;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("09:00");
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["outdoor_open", "yes", ""]);
  sheet.addRow(TABS.settings, ["outdoor_price", "599", ""]);
  sheet.addRow(TABS.settings, ["outdoor_deposit", "150", ""]);
  for (const p of ["studio", "outdoor"]) sheet.addRow(TABS.slots, [DAY, "15:00", "yes", p]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("choosing the kind of the next session", () => {
  it("lets the customer start an outdoor session: its price and deposit show before they book a slot", async () => {
    await settled("Ann");
    const two = await startOwnRound(mail("Ann"), "outdoor");
    expect([two.round, two.product]).toEqual([2, "outdoor"]);

    const view = myView(await fresh(), mail("Ann"), Date.now());
    expect(view.customer?.round).toBe(2);
    expect(view.product).toMatchObject({ id: "outdoor", price: 599, deposit: 150 });
    expect(view.estimate?.total).toBe(599);
  });

  it("keeps the studio for a customer who chooses it", async () => {
    await settled("Ann");
    const two = await startOwnRound(mail("Ann"), "studio");
    expect(two.product).toBe("studio");
    expect(myView(await fresh(), mail("Ann"), Date.now()).product.id).toBe("studio");
  });

  it("refuses the outdoor session while customers cannot book it", async () => {
    const rows = sheet.tabRows(TABS.settings);
    sheet.tabs.set(TABS.settings, rows.map((r) => (r[0] === "outdoor_open" ? ["outdoor_open", "no", ""] : r)));
    await settled("Ann");
    expect(await codeOf(startOwnRound(mail("Ann"), "outdoor"))).toBe("closed");
    expect((await fresh()).customers.filter((c) => c.round === 2)).toHaveLength(0);
  });

  it("lets staff start an outdoor session at the booth: checked in, priced and routed as outdoor", async () => {
    await addStation({ name: "Outdoor photo", after: "ST-shoot", outdoor_camera: true }, STAFF);
    const ann = await settled("Ann");
    const two = await nextRound(ann.id, STAFF, { product: "outdoor" });
    expect([two.round, two.product, Boolean(two.arrived_at)]).toEqual([2, "outdoor", true]);

    await progress(two.id, "start", STAFF);
    const snap = await fresh();
    const card = staffView(snap, Date.now()).customers.find((c) => c.id === two.id)!;
    expect(card.balance.total).toBe(599);
    expect(card.place?.name).toBe("Outdoor photo");
    const pass = passView(snap, snap.customers.find((c) => c.id === two.id)!.pass_code, Date.now())!;
    expect(pass.stations.map((s) => s.name)).toContain("Outdoor photo");
    expect(pass.stations.map((s) => s.name)).not.toContain("Photo");
  });

  it("goes by the slot once one is booked: the slot's session wins over the choice", async () => {
    await settled("Ann");
    const two = await startOwnRound(mail("Ann"), "outdoor");
    const booked = await bookSlot(two.id, DAY, "15:00", mail("Ann"), { product: "studio" });
    expect(booked.ok).toBe(true);
    expect(myView(await fresh(), mail("Ann"), Date.now()).product.id).toBe("studio");
  });

  it("still starts a studio session when no kind is given (an older page)", async () => {
    await settled("Ann");
    const two = await startOwnRound(mail("Ann"));
    expect(two.product).toBe("studio");
  });
});
