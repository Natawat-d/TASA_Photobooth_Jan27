import { describe, expect, it } from "vitest";
import { PROTECTION_MARKER, protectionRequests } from "@/lib/protect";
import type { TabKey } from "@/lib/schema";

const SHEET_IDS: Record<TabKey, number> = { settings: 10, slots: 20, staff: 30, customers: 40, bookings: 50, slips: 60, choices: 70, queue: 80, stations: 90, log: 100, sales: 110, stock: 120, bags: 130 };
const ALL = Object.keys(SHEET_IDS) as TabKey[];

/** A tab as the setup script sees it: no protections unless the test gives some. */
const tab = (key: TabKey, protections: string[] = []) => ({ key, sheetId: SHEET_IDS[key], protections });

type Sent = { addProtectedRange: { protectedRange: { range: Record<string, number>; description: string; warningOnly: boolean } } };
const sent = (tabs: ReturnType<typeof tab>[]) => (protectionRequests(tabs) as Sent[]).map((r) => r.addProtectedRange.protectedRange);

describe("protectionRequests", () => {
  it.each(["customers", "bookings", "slips", "choices", "queue", "stations"] as TabKey[])("protects the whole %s tab, which only the site writes", (key) => {
    const [p] = sent([tab(key)]);
    // No row or column limits: the range is the whole tab.
    expect(p.range).toEqual({ sheetId: SHEET_IDS[key] });
  });

  it.each(["settings", "slots", "staff"] as TabKey[])("protects only the header row of %s, which the team edits", (key) => {
    const [p] = sent([tab(key)]);
    expect(p.range).toEqual({ sheetId: SHEET_IDS[key], startRowIndex: 0, endRowIndex: 1 });
  });

  it("asks for one protection per tab, each one a warning that people can click through", () => {
    const all = sent(ALL.map((k) => tab(k)));
    expect(all.length).toBe(13);
    expect(all.map((p) => p.range.sheetId).sort((a, b) => a - b)).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130]);
    for (const p of all) expect(p.warningOnly).toBe(true);
    // A warning stops nobody, so there is no list of who may edit (Google ignores one if sent).
    for (const p of all) expect(p).not.toHaveProperty("editors");
  });

  it("labels every protection with the marker and a reason a person can read", () => {
    const all = sent(ALL.map((k) => tab(k)));
    expect(all.length).toBe(13);
    for (const p of all) {
      expect(p.description.startsWith(PROTECTION_MARKER)).toBe(true);
      expect(p.description.length).toBeGreaterThan(PROTECTION_MARKER.length + 20);
    }
  });

  it("adds nothing to a tab that already has one of our protections", () => {
    const again = protectionRequests([
      tab("customers", [`${PROTECTION_MARKER} written by the booking site.`]),
      tab("slots", [`${PROTECTION_MARKER} an older wording of the note`]),
    ]);
    expect(again).toEqual([]);
  });

  it("adds nothing on a second run", () => {
    const first = sent(ALL.map((k) => tab(k)));
    const second = protectionRequests(ALL.map((k, i) => tab(k, [first[i].description])));
    expect(second).toEqual([]);
  });

  it("does not count a protection someone else added as ours", () => {
    const out = sent([tab("bookings", ["Locked by the treasurer", ""]), tab("staff", ["Do not touch"])]);
    expect(out.map((p) => p.range.sheetId)).toEqual([50, 30]);
  });

  it("protects only the tabs that still need it", () => {
    const out = sent([tab("customers", [`${PROTECTION_MARKER} already here`]), tab("bookings"), tab("slips", ["someone else's"])]);
    expect(out.map((p) => p.range.sheetId)).toEqual([50, 60]);
  });
});
