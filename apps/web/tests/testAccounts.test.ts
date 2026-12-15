// Test accounts: staff mark a customer as a test account to try the live site. A test account
// goes through every screen but is left out of the sales, the stock and the day's takings.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { addStock, nextRound, progress, recordSale, register, saveOrder, setTestAccount } from "@/lib/service";
import { collectedOn, countByFilter, filterCustomers } from "@/lib/staffList";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
let sheet: FakeSheets;
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const view = async () => staffView(await loadSnapshot({ fresh: true }), Date.now());
const order = (paid: number) => ({ all_prints: 1, free_prints: 1, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: paid });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${DAY}T09:00:00+07:00`));
  sheet = new FakeSheets();
  sheet.addRow(TABS.slots, [DAY, "10:00", "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("test accounts", () => {
  it("are left out of the sales, the stock and the day's takings", async () => {
    await addStock({ item: "luxury_frame", qty: 10, note: "" }, STAFF);
    const real = await register(mail("Ann"), details("Ann"));
    const tester = await register(mail("Tom"), details("Tom"));
    for (const c of [real, tester]) await progress(c.id, "arrive", STAFF);
    await saveOrder(real.id, order(379), STAFF);
    await saveOrder(tester.id, order(379), STAFF);
    await setTestAccount(tester.id, true, STAFF);

    const v = await view();
    expect(v.customers.find((c) => c.id === tester.id)?.test).toBe("yes");
    expect(v.pos.days[DAY].booth_cash).toBe(379);
    expect(v.pos.days[DAY].items.sessions).toBe(1);
    expect(v.pos.stock.find((s) => s.item === "luxury_frame")?.left).toBe(9);
    expect(collectedOn(v.customers, DAY)).toEqual({ amount: 379, people: 1 });
    // Staff can list them on their own.
    expect(countByFilter(v.customers).test).toBe(1);
    expect(filterCustomers(v.customers, "test", "").map((c) => c.id)).toEqual([tester.id]);
    // And take the mark off again.
    await setTestAccount(tester.id, false, STAFF);
    expect((await view()).pos.days[DAY].booth_cash).toBe(758);
  });

  it("covers every session of the person, and a new session starts as a test too", async () => {
    const tom = await register(mail("Tom"), details("Tom"));
    for (const action of ["arrive", "start", "done"] as const) await progress(tom.id, action, STAFF);
    await saveOrder(tom.id, order(379), STAFF);
    const two = await nextRound(tom.id, STAFF);
    await setTestAccount(two.id, true, STAFF); // pressed on session 2's card
    let v = await view();
    expect(v.customers.filter((c) => c.email === mail("Tom")).map((c) => c.test)).toEqual(["yes", "yes"]);
    for (const action of ["start", "done"] as const) await progress(two.id, action, STAFF);
    await saveOrder(two.id, order(379), STAFF);
    const three = await nextRound(two.id, STAFF);
    v = await view();
    expect(v.customers.find((c) => c.id === three.id)?.test).toBe("yes");
  });

  it("writes each change to the Log tab", async () => {
    const tom = await register(mail("Tom"), details("Tom"));
    await setTestAccount(tom.id, true, STAFF);
    await setTestAccount(tom.id, false, STAFF);
    expect(sheet.tabRows(TABS.log).slice(1).map((r) => r[5])).toEqual(["test_on", "test_off"]);
  });

  it("does not touch quick sales", async () => {
    await recordSale({ minimal_frames: 1, luxury_frames: 0, extra_prints: 0, external_prints: 0, method: "cash", note: "" }, STAFF);
    expect((await view()).pos.days[DAY].quick_cash).toBe(60);
  });
});
