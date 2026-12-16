// The Sales page's "Reserved for each day": for every booth day from today on, the prints and
// frames of the people booked that day who have not checked in yet, so staff know what to bring.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { addStock, progress, register, saveOrder, setCancelled, setTestAccount, staffReserve } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY1 = "2027-01-20";
const DAY2 = "2027-01-21";
const STAFF = "staff@example.com";
const details = (name: string, asked: { minimal_frames?: number; luxury_frames?: number; extra_prints?: number } = {}) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "", ...asked,
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const reserved = async () => staffView(await loadSnapshot({ fresh: true }), Date.now()).pos.reserved;
const line = (date: string, sessions: number, prints: number, free_prints: number, minimal_frames: number, luxury_frames: number) => ({ date, sessions, prints, free_prints, minimal_frames, luxury_frames });

let ids: Record<string, string>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  const sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["included_prints", "1", ""]);
  sheet.addRow(TABS.settings, ["early_bird_cutoff", "2027-01-15T23:59:59+07:00", ""]);
  for (const time of ["08:30", "08:50", "09:10"]) sheet.addRow(TABS.slots, [DAY1, time, "yes", "studio"]);
  sheet.addRow(TABS.slots, [DAY2, "08:30", "yes", "studio"]);
  setSheetsApi(sheet);

  // Ann: Early Bird (2 free) and asked for 2 extra prints and a luxury frame.
  const ann = await register(mail("Ann"), details("Ann", { luxury_frames: 1, extra_prints: 2 }));
  await staffReserve(ann.id, DAY1, "08:30", STAFF, true);
  // Bo: not an Early Bird (1 free), asked for a minimal frame.
  const bo = await register(mail("Bo"), details("Bo", { minimal_frames: 1 }));
  await staffReserve(bo.id, DAY1, "08:50", STAFF, false);
  // Cy: an order saved before they come counts as it was saved.
  const cy = await register(mail("Cy"), details("Cy"));
  await staffReserve(cy.id, DAY2, "08:30", STAFF, false);
  await saveOrder(cy.id, { all_prints: 3, free_prints: 1, luxury_frames: 2, minimal_frames: 0, extra_time: 0, external_print: 1, note: "", balance_paid: 0 }, STAFF);
  // Dee: registered, no slot yet: counted apart, as they can still come.
  const dee = await register(mail("Dee"), details("Dee", { luxury_frames: 3 }));
  ids = { ann: ann.id, bo: bo.id, cy: cy.id, dee: dee.id };

  await addStock({ item: "paper", qty: 20, note: "" }, STAFF);
  await addStock({ item: "luxury_frame", qty: 5, note: "" }, STAFF);
});
afterEach(() => void vi.useRealTimers());

describe("reserved for each day", () => {
  it("adds up each day's bookings: prints (free ones too, external prints use paper) and frames", async () => {
    const r = await reserved();
    expect(r.days).toEqual([line(DAY1, 2, 5, 3, 1, 1), line(DAY2, 1, 4, 1, 0, 2)]);
    // Dee has no slot but can still come without one: their 3 luxury frames and free print count.
    expect(r.no_slot).toEqual(line("", 1, 1, 1, 0, 3));
    expect(r.total).toEqual(line("", 4, 10, 5, 1, 6));
  });

  it("says what stock would be left after all of them", async () => {
    const after = Object.fromEntries((await reserved()).after.map((a) => [a.item, a.left]));
    expect(after).toEqual({ minimal_frame: -1, luxury_frame: -1, paper: 10 });
  });

  it("someone who checks in leaves the reservation: their order is now stock used", async () => {
    vi.setSystemTime(new Date(`${DAY1}T08:45:00+07:00`));
    await progress(ids.bo, "arrive", STAFF);
    const r = await reserved();
    expect(r.days).toEqual([line(DAY1, 1, 4, 2, 0, 1), line(DAY2, 1, 4, 1, 0, 2)]);
    expect(Object.fromEntries(r.after.map((a) => [a.item, a.left]))).toEqual({ minimal_frame: -1, luxury_frame: -1, paper: 10 });
  });

  it("a day gone by is left out: whoever did not come is not coming", async () => {
    vi.setSystemTime(new Date(`${DAY2}T08:00:00+07:00`));
    expect((await reserved()).days).toEqual([line(DAY2, 1, 4, 1, 0, 2)]);
  });

  it("leaves out withdrawn customers and test accounts", async () => {
    await setCancelled(ids.ann, true, STAFF);
    await setTestAccount(ids.cy, true, STAFF);
    await setTestAccount(ids.dee, true, STAFF);
    const r = await reserved();
    expect(r.days).toEqual([line(DAY1, 1, 1, 1, 1, 0)]);
    expect(r.no_slot.sessions).toBe(0);
  });
});
