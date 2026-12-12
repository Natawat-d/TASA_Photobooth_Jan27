import { describe, expect, it } from "vitest";
import { parseSettings } from "@/lib/settings";
import { countByFilter, dayList, defaultDay, filterCustomers, isLate, matchesQuery } from "@/lib/staffList";
import type { Snapshot } from "@/lib/store";
import type { Claim, Customer } from "@/lib/types";
import { staffView, type StaffCustomer } from "@/lib/view";
import { makeClaim, makeCustomer } from "./factories";

const NOW = Date.parse("2027-01-20T08:50:00+07:00");
const DAY = "2027-01-20";

function build(customers: Customer[], claims: Claim[]): StaffCustomer[] {
  const snap: Snapshot = {
    fetchedAt: NOW,
    settings: parseSettings([]),
    slots: [],
    staff: new Set(),
    customers,
    claims,
    customerCols: new Map(),
    claimCols: new Map(),
    slipCounts: new Map(),
  };
  return staffView(snap, NOW).customers;
}

const claim = (customer_id: string, time: string, row: number, over: Partial<Claim> = {}) =>
  makeClaim({ row, claim_id: `b-${row}`, customer_id, date: DAY, time, status: "confirmed", hold_until: "", ...over });

const ann = makeCustomer({ id: "c-ann", row: 2, name: "Ann Lee", email: "ann@ait.example", photo_email: "ann.lee@gmail.example", student_id: "0125841", whatsapp: "+66 81 234 5678", pass_code: "PASS-ANN" });
const ben = makeCustomer({ id: "c-ben", row: 3, name: "Somchai Jaidee", email: "ben@ait.example", photo_email: "", student_id: "125999", whatsapp: "0899990000", pass_code: "PASS-BEN" });
const cat = makeCustomer({ id: "c-cat", row: 4, name: "Catherine", email: "", photo_email: "", student_id: "", whatsapp: "", source: "walk-in", pass_code: "PASS-CAT" });

const list = build(
  [ann, ben, cat],
  [claim("c-ann", "09:00", 2), claim("c-ben", "08:30", 3, { status: "submitted", slip_id: "S-1" })],
);
const [A, B, C] = list;

describe("matchesQuery", () => {
  it("matches everyone when the search box is empty", () => {
    expect(matchesQuery(A, "  ")).toBe(true);
  });
  it("finds by part of a name, whatever the capitals", () => {
    expect(matchesQuery(A, "ann")).toBe(true);
    expect(matchesQuery(B, "JAIDEE")).toBe(true);
    expect(matchesQuery(B, "ann")).toBe(false);
  });
  it("needs every word typed to match", () => {
    expect(matchesQuery(A, "lee ann")).toBe(true);
    expect(matchesQuery(A, "ann jaidee")).toBe(false);
  });
  it("finds by either email and by student ID", () => {
    expect(matchesQuery(A, "ann.lee@gmail")).toBe(true);
    expect(matchesQuery(A, "ait.example")).toBe(true);
    expect(matchesQuery(A, "0125841")).toBe(true);
    expect(matchesQuery(B, "125999")).toBe(true);
  });
  it("finds a phone number however it was written", () => {
    expect(matchesQuery(A, "0812345678")).toBe(true); // stored as +66 81 234 5678
    expect(matchesQuery(A, "812345678")).toBe(true);
    expect(matchesQuery(B, "+66899990000")).toBe(true); // stored as 0899990000
    expect(matchesQuery(B, "0812345678")).toBe(false);
  });
  it("finds by the code on a QR pass", () => {
    expect(matchesQuery(C, "PASS-CAT")).toBe(true);
  });
});

describe("filterCustomers and countByFilter", () => {
  it("counts people in each group", () => {
    expect(countByFilter(list)).toMatchObject({ all: 3, no_slot: 1, slips: 1, confirmed: 1, unpaid: 0, at_booth: 0, done: 0, other: 0 });
  });
  it("narrows by group and by search together", () => {
    expect(filterCustomers(list, "slips", "").map((c) => c.id)).toEqual(["c-ben"]);
    expect(filterCustomers(list, "all", "ann").map((c) => c.id)).toEqual(["c-ann"]);
    expect(filterCustomers(list, "slips", "ann")).toEqual([]);
  });
});

describe("dayList", () => {
  it("lists the people booked on a day in time order", () => {
    expect(dayList(list, DAY).map((c) => c.id)).toEqual(["c-ben", "c-ann"]);
    expect(dayList(list, "2027-01-21")).toEqual([]);
  });
});

describe("isLate", () => {
  it("flags a confirmed customer who has not arrived 10 minutes after their slot", () => {
    // Ann is confirmed for 09:00; now is 08:50
    expect(isLate(A, NOW, 10)).toBe(false);
    expect(isLate(A, Date.parse("2027-01-20T09:10:00+07:00"), 10)).toBe(false);
    expect(isLate(A, Date.parse("2027-01-20T09:10:01+07:00"), 10)).toBe(true);
  });
  it("never flags someone who has arrived, or who has no confirmed slot", () => {
    const arrived = build([{ ...ann, arrived_at: "2027-01-20T08:58:00+07:00" }], [claim("c-ann", "09:00", 2)])[0];
    expect(isLate(arrived, Date.parse("2027-01-20T09:30:00+07:00"), 10)).toBe(false);
    expect(isLate(C, Date.parse("2027-01-20T09:30:00+07:00"), 10)).toBe(false);
  });
});

describe("defaultDay", () => {
  const days = ["2027-01-20", "2027-01-21", "2027-01-22"];
  it("opens on today when today is a booth day", () => {
    expect(defaultDay(days, "2027-01-21")).toBe("2027-01-21");
  });
  it("opens on the next booth day before the event, and the last one after it", () => {
    expect(defaultDay(days, "2027-01-10")).toBe("2027-01-20");
    expect(defaultDay(days, "2027-02-01")).toBe("2027-01-22");
  });
  it("copes with no booth days at all", () => {
    expect(defaultDay([], "2027-01-10")).toBe("");
  });
});
