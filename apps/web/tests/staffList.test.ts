import { describe, expect, it } from "vitest";
import { parseSettings } from "@/lib/settings";
import { addOnsOf, boothBoard, boothExtras, collectedOn, countByFilter, dayList, defaultDay, filterCustomers, isLate, matchesQuery, paymentOf, phoneLinks } from "@/lib/staffList";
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
    choices: [],
    queue: [],
    queueEnd: 1, stations: [],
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

// ── the booth-day board, and what is still owed after the shoot ─────────────────

const at = (hhmm: string) => Date.parse(`${DAY}T${hhmm}:00+07:00`);
const iso = (hhmm: string) => `${DAY}T${hhmm}:00+07:00`;
const person = (id: string, row: number, over: Partial<Customer> = {}) =>
  makeCustomer({ id, row, name: id, email: `${id}@example.com`, photo_email: "", pass_code: `PASS-${id}`, ...over });
/** An order saved at the booth for the plain package, with this much paid. Deposit 100 is taken off 299. */
const paid = (amount: number): Partial<Customer> => ({ order_saved_at: iso("09:20"), o_all_prints: 1, o_free_prints: 1, balance_due: 199, balance_paid: amount, paid_at: amount ? iso("09:20") : "" });

describe("paymentOf", () => {
  const one = (over: Partial<Customer>) => build([person("p", 2, over)], [claim("p", "09:00", 2)])[0];
  it("is open until an order is saved at the booth, with what is expected still to collect", () => {
    expect(paymentOf(one({}))).toEqual({ state: "open", owed: 199 });
  });
  it("is paid when the amount saved covers what was due", () => {
    expect(paymentOf(one(paid(199)))).toEqual({ state: "paid", owed: 0 });
    expect(paymentOf(one(paid(250)))).toEqual({ state: "paid", owed: 0 });
  });
  it("is unpaid or part paid when an order was saved with too little", () => {
    expect(paymentOf(one(paid(0)))).toEqual({ state: "unpaid", owed: 199 });
    expect(paymentOf(one(paid(100)))).toEqual({ state: "part", owed: 99 });
  });
  it("goes by what was due when the order was saved, not by what today's prices or booking would make it", () => {
    // Paid 199 in full. The booking was cancelled afterwards, so a fresh sum takes no deposit off.
    const c = build([person("p", 2, paid(199))], [])[0];
    expect(c.balance.due).toBe(299);
    expect(paymentOf(c)).toEqual({ state: "paid", owed: 0 });
  });
});

describe("the follow-up filters", () => {
  const done = { arrived_at: iso("09:00"), started_at: iso("09:02"), done_at: iso("09:12") };
  const people = build(
    [
      person("paid-sent", 2, { ...done, ...paid(199), photo_email_sent_at: iso("11:00") }),
      person("paid-unsent", 3, { ...done, ...paid(199) }),
      person("owes", 4, { ...done, ...paid(100) }),
      person("no-order", 5, { ...done }),
      person("still-shooting", 6, { arrived_at: iso("09:30"), started_at: iso("09:32") }),
    ],
    [claim("paid-sent", "09:00", 2), claim("paid-unsent", "09:15", 3), claim("owes", "09:30", 4), claim("no-order", "09:45", 5), claim("still-shooting", "10:00", 6)],
  );
  it("lists people who are done but have not paid in full", () => {
    expect(filterCustomers(people, "to_pay", "").map((c) => c.id)).toEqual(["owes", "no-order"]);
  });
  it("lists people who are done and have not been sent their photos", () => {
    expect(filterCustomers(people, "photos", "").map((c) => c.id)).toEqual(["paid-unsent", "owes", "no-order"]);
  });
  it("counts both groups", () => {
    expect(countByFilter(people)).toMatchObject({ all: 5, done: 4, to_pay: 2, photos: 3, at_booth: 1 });
  });
});

describe("phoneLinks", () => {
  const thai = { tel: "tel:+66812345678", whatsapp: "https://wa.me/66812345678" };
  it("makes a call link and a WhatsApp link from a Thai mobile number", () => {
    expect(phoneLinks("081-234 5678")).toEqual(thai);
  });
  it("keeps a number written with its country code, wherever the + and the brackets are", () => {
    expect(phoneLinks("+66 81 234 5678")).toEqual(thai);
    expect(phoneLinks("(+66) 81 234 5678")).toEqual(thai);
    expect(phoneLinks("+66 (0)81 234 5678")).toEqual(thai);
    expect(phoneLinks("0066812345678")).toEqual(thai);
    expect(phoneLinks("66812345678")).toEqual(thai);
    expect(phoneLinks("+95 9 123 456 789")).toEqual({ tel: "tel:+959123456789", whatsapp: "https://wa.me/959123456789" });
    expect(phoneLinks("95 9 123 456 789")).toEqual({ tel: "tel:+959123456789", whatsapp: "https://wa.me/959123456789" });
  });
  it("offers only a call link when the country cannot be told, so WhatsApp never opens a stranger's number", () => {
    expect(phoneLinks("09 123 456 789")).toEqual({ tel: "tel:09123456789", whatsapp: null }); // a local number from another country
    expect(phoneLinks("9812345678")).toEqual({ tel: "tel:9812345678", whatsapp: null });
    expect(phoneLinks("812345678")).toEqual({ tel: "tel:812345678", whatsapp: null });
  });
  it("uses the first number when two were typed", () => {
    expect(phoneLinks("0812345678 / 0898765432")).toEqual(thai);
  });
  it("gives nothing for an empty box or something that is not a phone number", () => {
    expect(phoneLinks("")).toBeNull();
    expect(phoneLinks("LINE: annlee")).toBeNull();
    expect(phoneLinks("12345")).toBeNull();
    expect(phoneLinks("12345678901234567890")).toBeNull();
  });
});

describe("addOnsOf", () => {
  const one = (over: Partial<Customer>) => build([person("p", 2, over)], [claim("p", "09:00", 2)])[0];
  it("is empty for the plain package", () => {
    expect(addOnsOf(one({}))).toEqual([]);
  });
  it("lists what was asked for when registering", () => {
    expect(addOnsOf(one({ extra_prints: 2, luxury_frames: 1, minimal_frames: 3 }))).toEqual(["2 extra prints", "1 luxury frame", "3 minimal frames"]);
  });
  it("lists what was saved at the booth once there is an order", () => {
    const c = one({ extra_prints: 2, order_saved_at: iso("09:20"), o_all_prints: 2, o_free_prints: 1, o_extra_time: 1, o_external_print: 2 });
    expect(addOnsOf(c)).toEqual(["1 extra print", "1 extra time", "2 external prints"]);
  });
});

describe("boothBoard", () => {
  const settings = parseSettings([]); // shoot 10 minutes, late after 10
  const people = build(
    [
      person("ann", 2, { arrived_at: iso("08:55"), started_at: iso("09:01") }), // shooting
      person("ben", 3, { arrived_at: iso("09:05") }), // waiting, booked 09:15
      person("cat", 4), // booked 09:00, not here
      person("dee", 5), // booked 09:30, not due yet
      person("eve", 6, { arrived_at: iso("08:50") }), // walk-in waiting, no slot
      person("fay", 7, { arrived_at: iso("08:30"), started_at: iso("08:32"), done_at: iso("08:44") }), // done
      person("gus", 8), // slip not approved: not on the board
      person("hal", 9), // confirmed on another day
    ],
    [
      claim("ann", "08:45", 2),
      claim("ben", "09:15", 3),
      claim("cat", "09:00", 4),
      claim("dee", "09:30", 5),
      claim("fay", "08:30", 6),
      claim("gus", "09:45", 7, { status: "submitted", slip_id: "S-1" }),
      claim("hal", "09:00", 8, { date: "2027-01-21" }),
    ],
  );
  const board = boothBoard(people, DAY, at("09:08"), settings);

  it("shows who is shooting and how many minutes they have left", () => {
    expect(board.shooting.map((s) => [s.customer.id, s.minutesLeft])).toEqual([["ann", 3]]);
  });
  it("counts below zero when a shoot runs over", () => {
    expect(boothBoard(people, DAY, at("09:14"), settings).shooting[0].minutesLeft).toBe(-3);
  });
  it("shows the extra time a shoot running over will add at Done", () => {
    expect(board.shooting[0].extraTime).toBe(0);
    expect(boothBoard(people, DAY, at("09:25"), settings).shooting[0].extraTime).toBe(3); // 14 minutes over
  });
  it("never shows more minutes than a whole shoot, when the screen's clock is a few seconds behind", () => {
    // Start was pressed at 09:01; a screen whose clock still says 09:00:52 must not show 11.
    expect(boothBoard(people, DAY, at("09:01") - 8_000, settings).shooting[0].minutesLeft).toBe(10);
  });
  it("follows the shoot length in Settings", () => {
    const longer = parseSettings([{ key: "shoot_minutes", value: "15" }]);
    expect(boothBoard(people, DAY, at("09:08"), longer).shooting[0].minutesLeft).toBe(8);
  });
  it("counts an outdoor shoot down from the outdoor length, 20 minutes", () => {
    const two = build(
      [person("ann", 2, { arrived_at: iso("08:55"), started_at: iso("09:01") }), person("out", 3, { arrived_at: iso("08:55"), started_at: iso("09:01") })],
      [claim("ann", "08:50", 2), claim("out", "08:50", 3, { product: "outdoor" })],
    );
    expect(boothBoard(two, DAY, at("09:08"), settings).shooting.map((s) => [s.customer.id, s.minutesLeft])).toEqual([
      ["ann", 3],
      ["out", 13],
    ]);
    const own = parseSettings([{ key: "outdoor_shoot_minutes", value: "30" }]);
    expect(boothBoard(two, DAY, at("09:08"), own).shooting.map((s) => s.minutesLeft)).toEqual([3, 23]);
  });
  it("queues the people who are here first, by slot time, then the bookings still to come", () => {
    // Eve walked in at 08:50, so she stands before Ben's 09:15 slot.
    expect(board.queue.map((c) => c.id)).toEqual(["eve", "ben", "cat", "dee"]);
  });
  it("lists who to phone: confirmed, their time has come, and not here", () => {
    expect(board.toCall.map((c) => c.id)).toEqual(["cat"]);
    expect(boothBoard(people, DAY, at("09:30"), settings).toCall.map((c) => c.id)).toEqual(["cat", "dee"]);
    expect(boothBoard(people, DAY, at("08:59"), settings).toCall).toEqual([]);
  });
  it("leaves out people booked on another day, unless they are at the booth", () => {
    expect([...board.queue, ...board.toCall].some((c) => c.id === "hal")).toBe(false);
  });
  it("leaves yesterday's leftovers off today's board", () => {
    const stale = build(
      [
        person("old-wait", 2, { arrived_at: "2027-01-19T16:50:00+07:00" }), // pressed Arrived yesterday, never started
        person("old-shoot", 3, { arrived_at: "2027-01-19T16:40:00+07:00", started_at: "2027-01-19T16:45:00+07:00" }), // never pressed Done
        person("today", 4),
      ],
      [claim("today", "15:10", 2)],
    );
    const b = boothBoard(stale, DAY, at("15:02"), settings);
    expect(b.shooting).toEqual([]);
    expect(b.queue.map((c) => c.id)).toEqual(["today"]);
  });
  it("puts bookings that are late behind the ones still expected, and keeps them on the list to phone", () => {
    const people = build([person("gone", 2), person("soon", 3), person("just", 4)], [claim("gone", "09:00", 2), claim("soon", "15:10", 3), claim("just", "14:55", 4)]);
    const b = boothBoard(people, DAY, at("15:02"), settings);
    // "just" is 7 minutes after their time: not late yet (late is after 10), so they keep their place.
    expect(b.queue.map((c) => c.id)).toEqual(["just", "soon", "gone"]);
    expect(b.toCall.map((c) => c.id)).toEqual(["gone", "just"]);
  });
  it("stands someone who came after their slot time where they arrived, behind people waiting on time", () => {
    const people = build(
      [person("came-late", 2, { arrived_at: iso("10:40") }), person("on-time", 3, { arrived_at: iso("10:25") })],
      [claim("came-late", "10:00", 2), claim("on-time", "10:30", 3)],
    );
    expect(boothBoard(people, DAY, at("10:41"), settings).queue.map((c) => c.id)).toEqual(["on-time", "came-late"]);
  });
  it("shows no number when the start time in the sheet cannot be read", () => {
    const odd = build([person("odd", 2, { arrived_at: iso("09:00"), started_at: "about nine" })], [claim("odd", "09:00", 2)]);
    expect(boothBoard(odd, DAY, at("09:08"), settings).shooting.map((s) => [s.customer.id, s.minutesLeft])).toEqual([["odd", null]]);
  });
});

describe("boothExtras: people at the booth on a day without a slot on it", () => {
  const people = build(
    [
      person("walk-waiting", 2, { arrived_at: iso("09:10") }),
      person("walk-done", 3, { arrived_at: iso("08:40"), started_at: iso("08:45"), done_at: iso("08:56") }),
      person("booked-today", 4, { arrived_at: iso("08:55") }),
      person("other-day-here", 5, { arrived_at: iso("09:00"), started_at: iso("09:05") }),
      person("came-yesterday", 6, { arrived_at: "2027-01-19T10:00:00+07:00", started_at: "2027-01-19T10:02:00+07:00", done_at: "2027-01-19T10:12:00+07:00" }),
      person("never-came", 7),
    ],
    [claim("booked-today", "09:00", 2), claim("other-day-here", "09:00", 3, { date: "2027-01-21" })],
  );
  it("lists walk-ins and people booked on another day who came today, also once they are done", () => {
    expect(boothExtras(people, DAY).map((c) => c.id)).toEqual(["walk-done", "other-day-here", "walk-waiting"]);
  });
  it("on another day lists only who is at the booth right now", () => {
    expect(boothExtras(people, "2027-01-22").map((c) => c.id)).toEqual(["booked-today", "other-day-here", "walk-waiting"]);
  });
});

describe("collectedOn", () => {
  it("adds up what was saved as paid at the booth on a day", () => {
    const people = build(
      [
        person("a", 2, paid(199)),
        person("b", 3, paid(100)),
        person("c", 4, { ...paid(500), paid_at: "2027-01-21T09:00:00+07:00" }),
        person("d", 5, paid(0)),
      ],
      [],
    );
    expect(collectedOn(people, DAY)).toEqual({ amount: 299, people: 2 });
    expect(collectedOn(people, "2027-01-21")).toEqual({ amount: 500, people: 1 });
    expect(collectedOn(people, "2027-01-22")).toEqual({ amount: 0, people: 0 });
  });
});
