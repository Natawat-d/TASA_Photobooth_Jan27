import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { addWalkIn, progress, register, staffReserve } from "@/lib/service";
import { queueNoOf } from "@/lib/stations";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { FakeSheets } from "./fakeSheets";

const T0 = new Date("2027-01-20T08:20:00+07:00");
const DAY = "2027-01-20";
const STAFF = "staff@example.com";

let sheet: FakeSheets;

const details = (name: string) => ({
  name,
  student_id: "125841",
  program: "Master's degree",
  photo_email: `${name.toLowerCase()}@personal.example`,
  whatsapp: "+66812345678",
  minimal_frames: 0,
  luxury_frames: 0,
  extra_prints: 0,
  notes: "",
});

const signUp = (name: string) => register(`${name.toLowerCase()}@example.com`, details(name));
/** Someone with a paid slot of their own: nobody who registered online is checked in without one. */
async function paidUp(name: string) {
  const c = await signUp(name);
  const time = `13:${String(sheet.tabs.get(TABS.slots)!.length).padStart(2, "0")}`;
  sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  await staffReserve(c.id, DAY, time, STAFF, true);
  return c;
}
const numberOf = async (id: string, day = DAY) => queueNoOf((await loadSnapshot({ fresh: true })).queue, id, day);
const minutes = (n: number) => vi.setSystemTime(new Date(Date.now() + n * 60_000));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  sheet = new FakeSheets();
  for (const time of ["08:30", "08:45", "09:00"]) sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  setSheetsApi(sheet);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("queue numbers at check-in", () => {
  it("gives each person the next number of the day when they check in", async () => {
    const ann = await paidUp("Ann");
    const ben = await paidUp("Ben");
    expect(await numberOf(ann.id)).toBeNull();

    await progress(ben.id, "arrive", STAFF);
    minutes(2);
    await progress(ann.id, "arrive", STAFF);
    expect(await numberOf(ben.id)).toBe(1);
    expect(await numberOf(ann.id)).toBe(2);
  });

  it("gives a walk-in a number too, and one to someone whose shoot was started without checking in", async () => {
    const walk = await addWalkIn({ ...details("Walk"), email: "" }, STAFF);
    const ann = await paidUp("Ann");
    await progress(walk.id, "arrive", STAFF);
    await progress(ann.id, "start", STAFF);
    expect(await numberOf(walk.id)).toBe(1);
    expect(await numberOf(ann.id)).toBe(2);
  });

  it("keeps the number through the shoot, and when a check-in is undone and made again", async () => {
    const ann = await paidUp("Ann");
    const ben = await paidUp("Ben");
    await progress(ann.id, "arrive", STAFF);
    await progress(ben.id, "arrive", STAFF);
    await progress(ann.id, "start", STAFF);
    await progress(ann.id, "done", STAFF);
    expect(await numberOf(ann.id)).toBe(1);

    await progress(ben.id, "undo", STAFF); // checked in by mistake
    const cat = await paidUp("Cat");
    await progress(cat.id, "arrive", STAFF);
    await progress(ben.id, "arrive", STAFF);
    expect(await numberOf(ben.id)).toBe(2);
    expect(await numberOf(cat.id)).toBe(3);
    // one line in the Queue tab per person and day
    expect(sheet.tabs.get(TABS.queue)!.length).toBe(1 + 3);
  });

  it("starts again at 1 on the next day", async () => {
    const ann = await paidUp("Ann");
    await progress(ann.id, "arrive", STAFF);
    vi.setSystemTime(new Date("2027-01-21T08:20:00+07:00"));
    const ben = await paidUp("Ben");
    await progress(ben.id, "arrive", STAFF);
    expect(await numberOf(ben.id, "2027-01-21")).toBe(1);
    expect(await numberOf(ann.id, DAY)).toBe(1);
  });

  it("never gives two people the same number when two desks check in at the same moment", async () => {
    const people = [];
    for (const name of ["Ann", "Ben", "Cat", "Dao"]) people.push(await paidUp(name));
    await Promise.all(people.map((p) => progress(p.id, "arrive", STAFF)));
    const numbers = [];
    for (const p of people) numbers.push(await numberOf(p.id));
    expect([...numbers].sort()).toEqual([1, 2, 3, 4]);
  });

  it("gives a number to someone who was already checked in before numbers existed, at their next step", async () => {
    const ann = await signUp("Ann");
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    const row = sheet.findRow(TABS.customers, "id", ann.id);
    const header = sheet.tabs.get(TABS.customers)![0];
    await sheet.updateCells(TABS.customers, row, [{ col: header.indexOf("arrived_at"), value: "2027-01-20T08:10:00+07:00" }]);
    expect(await numberOf(ann.id)).toBeNull();
    await progress(ann.id, "start", STAFF);
    expect(await numberOf(ann.id)).toBe(1);
  });

  it("does not hand out a number for a no-show", async () => {
    const ann = await signUp("Ann");
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    await progress(ann.id, "no_show", STAFF);
    expect(await numberOf(ann.id)).toBeNull();
    expect(sheet.tabs.get(TABS.queue)!.length).toBe(1);
  });

  it("skips a line someone left half-typed in the Queue tab", async () => {
    sheet.addRow(TABS.queue, ["", "", ""]);
    sheet.addRow(TABS.queue, ["not a day", "c-x", ""]);
    const ann = await paidUp("Ann");
    await progress(ann.id, "arrive", STAFF);
    expect(await numberOf(ann.id)).toBe(1);
  });

  it("shows the new number from memory when nobody else checked in meanwhile", async () => {
    const ann = await paidUp("Ann");
    await loadSnapshot({ fresh: true });
    const before = sheet.reads;
    await progress(ann.id, "arrive", STAFF);
    expect(queueNoOf((await loadSnapshot()).queue, ann.id, DAY)).toBe(1);
    expect(sheet.reads - before).toBe(1); // the one fresh read the check-in itself makes
  });
});
