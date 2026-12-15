// A shoot that runs over its length gets one unit of extra time for each started 5 minutes
// over, added to the order when staff press Done: 14 minutes over is 3 units.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extraTimeUnits } from "@/lib/products";
import { TABS } from "@/lib/schema";
import { progress, register, saveOrder } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { FakeSheets } from "./fakeSheets";

const STAFF = "staff@example.com";
const DAY = "2027-01-20";
const at = (hhmm: string) => vi.setSystemTime(new Date(`${DAY}T${hhmm}+07:00`));
const iso = (hhmm: string) => new Date(`${DAY}T${hhmm}+07:00`).toISOString();
const ms = (hhmm: string) => Date.parse(`${DAY}T${hhmm}+07:00`);
const settings = { shoot_minutes: 10, outdoor_shoot_minutes: 20, extra_time_minutes: 5 };
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const customer = async (id: string) => (await loadSnapshot({ fresh: true })).customers.find((c) => c.id === id)!;
let sheet: FakeSheets;

describe("extra time for a shoot that runs over", () => {
  it("counts each started 5 minutes over the shoot, in whole minutes", () => {
    const studio = (end: string) => extraTimeUnits(settings, "studio", iso("09:00:00"), ms(end));
    expect(studio("09:24:00")).toBe(3); // 14 minutes over
    expect(studio("09:14:59")).toBe(1); // 4 minutes over
    expect(studio("09:15:00")).toBe(1); // 5 minutes over
    expect(studio("09:16:00")).toBe(2); // 6 minutes over
    expect(studio("09:11:00")).toBe(1); // 1 minute over
    expect(studio("09:10:59")).toBe(0); // under a minute over: the time it takes to press Done
    expect(studio("09:08:00")).toBe(0);
    expect(extraTimeUnits(settings, "outdoor", iso("09:00:00"), ms("09:34:00"))).toBe(3); // a 20-minute shoot, 14 over
  });

  it("adds nothing when the setting is 0 or the start cannot be read", () => {
    expect(extraTimeUnits({ ...settings, extra_time_minutes: 0 }, "studio", iso("09:00:00"), ms("09:40:00"))).toBe(0);
    expect(extraTimeUnits(settings, "studio", "", ms("09:40:00"))).toBe(0);
  });
});

describe("Done adds the extra time to the order", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("08:50:00");
    sheet = new FakeSheets();
    setSheetsApi(sheet);
    sheet.addRow(TABS.settings, ["price_extra_time", "100", ""]);
  });
  afterEach(() => void vi.useRealTimers());

  async function shoot(until: string) {
    const ann = await register(`ann@example.com`, details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    at("09:00:00");
    await progress(ann.id, "start", STAFF);
    const before = await customer(ann.id);
    at(until);
    await progress(ann.id, "done", STAFF);
    return { id: ann.id, before, after: await customer(ann.id) };
  }

  it("14 minutes over: 3 extra time, and the customer owes 3 × its price more", async () => {
    const { before, after } = await shoot("09:24:00");
    expect(before.o_extra_time).toBe(0);
    expect(after.o_extra_time).toBe(3);
    expect(after.balance_due).toBe(before.balance_due + 300);
  });

  it("a shoot within its time changes nothing", async () => {
    const { before, after } = await shoot("09:10:30");
    expect(after.o_extra_time).toBe(0);
    expect(after.balance_due).toBe(before.balance_due);
  });

  it("never lowers the extra time staff already put in the order", async () => {
    const ann = await register(`ann@example.com`, details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    at("09:00:00");
    await progress(ann.id, "start", STAFF);
    const c = await customer(ann.id);
    await saveOrder(ann.id, {
      all_prints: c.o_all_prints, free_prints: c.o_free_prints, luxury_frames: 0, minimal_frames: 0,
      extra_time: 4, external_print: 0, note: "", balance_paid: 0,
    }, STAFF);
    const saved = await customer(ann.id);
    at("09:24:00");
    await progress(ann.id, "done", STAFF);
    const after = await customer(ann.id);
    expect(after.o_extra_time).toBe(4);
    expect(after.balance_due).toBe(saved.balance_due);
  });

  it("pressing Done again later adds nothing more", async () => {
    const { id } = await shoot("09:24:00");
    at("09:40:00");
    await progress(id, "done", STAFF);
    expect((await customer(id)).o_extra_time).toBe(3);
  });

  it("Done pressed without a Start shoot first adds nothing", async () => {
    const ann = await register(`ann@example.com`, details("Ann"));
    at("09:30:00");
    await progress(ann.id, "done", STAFF);
    expect((await customer(ann.id)).o_extra_time).toBe(0);
  });
});
