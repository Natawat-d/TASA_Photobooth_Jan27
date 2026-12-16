// Early Bird customers get free prints (2, the `early_bird_prints` setting) put in their order
// at check-in. Everyone else gets the session's `included_prints` (0 on the real sheet since
// 16 Dec 2026: no free print unless Early Bird).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { progress, register, staffReserve } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const details = (name: string, extra_prints = 0) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const customer = async (id: string) => (await loadSnapshot({ fresh: true })).customers.find((c) => c.id === id)!;
let sheet: FakeSheets;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["deposit_amount", "150", ""]);
  sheet.addRow(TABS.settings, ["included_prints", "0", ""]);
  sheet.addRow(TABS.settings, ["early_bird_cutoff", "2027-01-15T23:59:59+07:00", ""]);
  for (const time of ["08:30", "08:50"]) sheet.addRow(TABS.slots, [DAY, time, "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("free prints at check-in", () => {
  it("an Early Bird starts with 2 free prints, on top of the extra prints they asked for", async () => {
    const ann = await register(mail("Ann"), details("Ann", 1));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true); // deposit taken before the cut-off
    vi.setSystemTime(new Date(`${DAY}T08:25:00+07:00`));
    await progress(ann.id, "arrive", STAFF);

    const c = await customer(ann.id);
    expect([c.o_all_prints, c.o_free_prints]).toEqual([3, 2]);
    expect(c.balance_due).toBe(299 - 150 + 40); // only the one extra print is charged
  });

  it("someone who is not an Early Bird gets no free print", async () => {
    const bo = await register(mail("Bo"), details("Bo", 1));
    await staffReserve(bo.id, DAY, "08:50", STAFF, false);
    vi.setSystemTime(new Date(`${DAY}T08:45:00+07:00`));
    await progress(bo.id, "arrive", STAFF);

    const c = await customer(bo.id);
    expect([c.o_all_prints, c.o_free_prints]).toEqual([1, 0]);
    expect(c.balance_due).toBe(299 + 40);
  });

  it("the staff card shows the Early Bird's prints before check-in too", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    const seen = staffView(await loadSnapshot({ fresh: true }), Date.now()).customers.find((c) => c.id === ann.id)!;
    expect([seen.order.all_prints, seen.order.free_prints, seen.early_bird]).toEqual([2, 2, true]);
  });

  it("follows the early_bird_prints setting", async () => {
    sheet.addRow(TABS.settings, ["early_bird_prints", "1", ""]);
    const ann = await register(mail("Ann"), details("Ann"));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    vi.setSystemTime(new Date(`${DAY}T08:25:00+07:00`));
    await progress(ann.id, "arrive", STAFF);
    expect((await customer(ann.id)).o_free_prints).toBe(1);
  });

  it("the staff card has what they asked for with the prints: all of them and how many free", async () => {
    const ann = await register(mail("Ann"), details("Ann", 1));
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    const bo = await register(mail("Bo"), details("Bo", 0));
    await staffReserve(bo.id, DAY, "08:50", STAFF, false);
    const cards = staffView(await loadSnapshot({ fresh: true }), Date.now()).customers;
    const asked = (id: string) => cards.find((c) => c.id === id)!.asked;
    expect([asked(ann.id).all_prints, asked(ann.id).free_prints]).toEqual([3, 2]); // 1 asked for + 2 free
    expect([asked(bo.id).all_prints, asked(bo.id).free_prints]).toEqual([0, 0]);
  });
});
