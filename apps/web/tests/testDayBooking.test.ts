// A test account books only on the test day (the rehearsal day in `test_days`), even its slots
// closed to students; a real customer never books a test day.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { bookSlot, register, setTestAccount } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { slotsView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const TEST_DAY = "2027-01-20";
const REAL_DAY = "2027-01-21";
const STAFF = "staff@example.com";
let sheet: FakeSheets;
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const days = async (id: string) => slotsView(await loadSnapshot({ fresh: true }), id, Date.now()).products.flatMap((p) => p.days.map((d) => `${d.date}:${d.slots.map((s) => `${s.time}=${s.state}`).join(",")}`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-19T10:00:00+07:00"));
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["test_days", TEST_DAY, ""]);
  sheet.addRow(TABS.slots, [TEST_DAY, "10:00", "no", "studio"]); // the rehearsal's staff-only slots
  sheet.addRow(TABS.slots, [TEST_DAY, "10:20", "yes", "studio"]); // even one left open by mistake
  sheet.addRow(TABS.slots, [REAL_DAY, "10:00", "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("booking on the test day", () => {
  it("a test account sees and books only the test day's slots, closed ones too", async () => {
    const tom = await register(mail("Tom"), details("Tom"));
    await setTestAccount(tom.id, true, STAFF);
    expect(await days(tom.id)).toEqual([`${TEST_DAY}:10:00=free,10:20=free`]);
    const ok = await bookSlot(tom.id, TEST_DAY, "10:00", mail("Tom"));
    expect(ok.ok).toBe(true);
    const real = await bookSlot(tom.id, REAL_DAY, "10:00", mail("Tom"));
    expect(real).toEqual({ ok: false, reason: "closed" });
  });

  it("a real customer never sees or books a test day, even a slot left open there", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    expect(await days(ann.id)).toEqual([`${REAL_DAY}:10:00=free`]);
    expect(await bookSlot(ann.id, TEST_DAY, "10:20", mail("Ann"))).toEqual({ ok: false, reason: "closed" });
    expect((await bookSlot(ann.id, REAL_DAY, "10:00", mail("Ann"))).ok).toBe(true);
  });
});
