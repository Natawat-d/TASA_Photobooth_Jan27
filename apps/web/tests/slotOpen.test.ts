// Staff open and close a slot from the Schedule: it writes `yes`/`no` in that slot's `open`
// cell of the Slots tab. A closed slot cannot be booked by students; a booking already in it stays.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { bookSlot, register, setSlotOpen, staffReserve } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const slotOf = async (time: string, product = "studio") => (await fresh()).slots.find((s) => s.date === DAY && s.time === time && s.product === product)!;
let sheet: FakeSheets;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["outdoor_open", "yes", ""]);
  sheet.addRow(TABS.slots, [DAY, "08:30", "yes", "studio"]);
  sheet.addRow(TABS.slots, [DAY, "08:30", "yes", "outdoor"]);
  sheet.addRow(TABS.slots, [DAY, "08:50", "no", ""]); // empty product: studio
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("staff open and close slots", () => {
  it("closing a slot writes no in its row, and students can no longer book it", async () => {
    await setSlotOpen({ product: "studio", date: DAY, time: "08:30" }, false, STAFF);
    expect(sheet.tabRows(TABS.slots)[1][2]).toBe("no");
    expect(sheet.tabRows(TABS.slots)[2][2]).toBe("yes"); // the outdoor slot at the same time is untouched
    expect((await slotOf("08:30")).open).toBe(false);
    const ann = await register(mail("Ann"), details("Ann"));
    expect(await bookSlot(ann.id, DAY, "08:30", mail("Ann"))).toEqual({ ok: false, reason: "closed" });
    expect(sheet.tabRows(TABS.log).some((r) => r.includes("slot_closed"))).toBe(true);
  });

  it("opening a closed slot lets students book it", async () => {
    await setSlotOpen({ product: "studio", date: DAY, time: "08:50" }, true, STAFF);
    expect(sheet.tabRows(TABS.slots)[3][2]).toBe("yes");
    const ann = await register(mail("Ann"), details("Ann"));
    expect((await bookSlot(ann.id, DAY, "08:50", mail("Ann"))).ok).toBe(true);
    expect(sheet.tabRows(TABS.log).some((r) => r.includes("slot_opened"))).toBe(true);
  });

  it("closing a booked slot keeps the booking", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    await setSlotOpen({ product: "studio", date: DAY, time: "08:30" }, false, STAFF);
    const s = staffView(await fresh(), Date.now()).slots.find((x) => x.date === DAY && x.time === "08:30" && x.product === "studio")!;
    expect([s.open, s.state, s.customer_id]).toEqual([false, "confirmed", ann.id]);
  });

  it("finds the row by its header, wherever the open column is, and changes only the first row of a repeated slot", async () => {
    const other = new FakeSheets();
    other.tabs.set(TABS.slots, [["product", "open", "time", "date"], ["studio", "yes", "8:30", DAY], ["studio", "yes", "08:30", DAY]]);
    setSheetsApi(other);
    await setSlotOpen({ product: "studio", date: DAY, time: "08:30" }, false, STAFF);
    expect(other.tabRows(TABS.slots)[1][1]).toBe("no");
    expect(other.tabRows(TABS.slots)[2][1]).toBe("yes");
  });

  it("refuses a slot that is not in the Slots tab", async () => {
    await expect(setSlotOpen({ product: "outdoor", date: DAY, time: "08:50" }, false, STAFF)).rejects.toMatchObject({ code: "not_found" });
  });
});
