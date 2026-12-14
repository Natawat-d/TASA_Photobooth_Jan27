import { describe, expect, it } from "vitest";
import { parseSettings } from "@/lib/settings";
import type { Snapshot } from "@/lib/store";
import { myView, passView, publicSettings, slotsView, staffView } from "@/lib/view";
import type { Claim, Customer, Slot } from "@/lib/types";
import { makeClaim, makeCustomer } from "./factories";

const NOW = Date.parse("2027-01-10T10:00:00+07:00");
const DAY = "2027-01-20";

function snapshot(over: {
  settings?: { key: string; value: string }[];
  slots?: Slot[];
  customers?: Customer[];
  claims?: Claim[];
} = {}): Snapshot {
  return {
    fetchedAt: NOW,
    settings: parseSettings(over.settings ?? []),
    slots: over.slots ?? [
      { date: DAY, time: "08:30", open: true, product: "studio" },
      { date: DAY, time: "08:45", open: true, product: "studio" },
      { date: DAY, time: "09:00", open: false, product: "studio" },
      { date: "2027-01-05", time: "08:30", open: true, product: "studio" },
    ],
    staff: new Set(["staff@example.com"]),
    customers: over.customers ?? [],
    claims: over.claims ?? [],
    customerCols: new Map(),
    claimCols: new Map(),
    slipCounts: new Map(),
    choices: [],
    queue: [],
    queueEnd: 1, stations: [],
  };
}

const ann = makeCustomer({ id: "c-ann", email: "ann@example.com", name: "Ann", row: 2 });
const ben = makeCustomer({ id: "c-ben", email: "ben@example.com", name: "Ben Secret", row: 3, pass_code: "pass-ben" });
const confirmed = (customer: Customer, time: string, row: number) =>
  makeClaim({ row, claim_id: `b-${row}`, customer_id: customer.id, customer_name: customer.name, customer_email: customer.email, date: DAY, time, status: "confirmed", hold_until: "" });

describe("publicSettings", () => {
  it("shows prices but keeps the email templates and Drive folder to staff", () => {
    const shown = publicSettings(parseSettings([{ key: "drive_parent_folder_id", value: "folder-123" }]));
    expect(shown.package_price).toBe(299);
    expect(shown.deposit_amount).toBe(100);
    expect(JSON.stringify(shown)).not.toContain("folder-123");
    expect(Object.keys(shown)).not.toContain("email_photo_body");
  });
});

describe("myView", () => {
  it("does not tell the student how the reminder email went: that is for staff", () => {
    const claim = { ...confirmed(ann, "08:30", 2), reminder_status: "failed", reminder_at: "2027-01-20T08:00:00+07:00" };
    const view = myView(snapshot({ customers: [ann], claims: [claim] }), "ann@example.com", NOW);
    expect(view.booking).toMatchObject({ status: "confirmed", reminder_status: "", reminder_at: "" });
    expect(staffView(snapshot({ customers: [ann], claims: [claim] }), NOW).customers[0].booking).toMatchObject({ reminder_status: "failed" });
  });

  it("tells a signed-in person who has not registered that they have no record", () => {
    const view = myView(snapshot(), "new@example.com", NOW);
    expect(view.customer).toBeNull();
    expect(view.status).toBeNull();
    expect(view.booking).toBeNull();
  });

  it("finds the record by sign-in email, whatever its capital letters", () => {
    const view = myView(snapshot({ customers: [ann] }), "Ann@Example.com", NOW);
    expect(view.customer?.name).toBe("Ann");
    expect(view.status).toBe("registered");
  });

  it("shows the slot being held and when the hold runs out", () => {
    const hold = makeClaim({ customer_id: "c-ann", date: DAY, time: "08:30", hold_until: "2027-01-10T10:10:00+07:00" });
    const view = myView(snapshot({ customers: [ann], claims: [hold] }), "ann@example.com", NOW);
    expect(view.status).toBe("slot_held");
    expect(view.booking).toMatchObject({ date: DAY, time: "08:30", hold_until: "2027-01-10T10:10:00+07:00" });
  });

  it("shows the reason when the slip was rejected", () => {
    const hold = makeClaim({ customer_id: "c-ann", hold_until: "2027-01-11T10:00:00+07:00", reject_reason: "Amount is 50, not 100" });
    const view = myView(snapshot({ customers: [ann], claims: [hold] }), "ann@example.com", NOW);
    expect(view.status).toBe("slip_rejected");
    expect(view.booking?.reject_reason).toBe("Amount is 50, not 100");
  });

  it("estimates what is left to pay at the booth from the add-ons asked for", () => {
    const withAddOns = { ...ann, minimal_frames: 1, extra_prints: 2 };
    const before = myView(snapshot({ customers: [withAddOns] }), "ann@example.com", NOW);
    expect(before.estimate).toMatchObject({ total: 439, deposit: 0, due: 439 }); // 299 + 60 + 2 × 40
    const after = myView(snapshot({ customers: [withAddOns], claims: [confirmed(withAddOns, "08:30", 2)] }), "ann@example.com", NOW);
    expect(after.estimate).toMatchObject({ total: 439, deposit: 100, due: 339 });
  });

  it("drops a hold that has run out", () => {
    const hold = makeClaim({ customer_id: "c-ann", hold_until: "2027-01-10T09:59:00+07:00" });
    const view = myView(snapshot({ customers: [ann], claims: [hold] }), "ann@example.com", NOW);
    expect(view.status).toBe("registered");
    expect(view.booking).toBeNull();
  });
});

describe("slotsView", () => {
  const snap = snapshot({ customers: [ann, ben], claims: [confirmed(ben, "08:30", 2)] });

  it("groups the slots that can still be booked by day", () => {
    const view = slotsView(snap, "c-ann", NOW);
    expect(view.products[0].days.map((d) => d.date)).toEqual([DAY]); // 5 Jan is already past
    expect(view.products[0].days[0].slots.map((s) => [s.time, s.state])).toEqual([
      ["08:30", "taken"],
      ["08:45", "free"],
      ["09:00", "closed"],
    ]);
  });

  it("leaves out a day whose slots are all closed to students, such as a staff rehearsal day", () => {
    const rehearsal = "2027-01-12";
    const slots = [
      ...snapshot().slots,
      { date: rehearsal, time: "09:00", open: false, product: "studio" as const },
      { date: rehearsal, time: "09:20", open: false, product: "studio" as const },
    ];
    expect(slotsView(snapshot({ slots }), "c-ann", NOW).products[0].days.map((d) => d.date)).toEqual([DAY]);
    // A student staff put in one of those slots still sees that day, with their slot.
    const theirs = snapshot({ slots, customers: [ann], claims: [{ ...confirmed(ann, "09:00", 2), date: rehearsal }] });
    const days = slotsView(theirs, "c-ann", NOW).products[0].days;
    expect(days.map((d) => d.date)).toEqual([rehearsal, DAY]);
    expect(days[0].slots.map((s) => s.state)).toEqual(["mine", "closed"]);
  });

  it("marks the viewer's own slot", () => {
    const view = slotsView(snap, "c-ben", NOW);
    expect(view.products[0].days[0].slots[0].state).toBe("mine");
  });

  it("never tells a student who holds a slot", () => {
    const text = JSON.stringify(slotsView(snap, "c-ann", NOW));
    expect(text).not.toContain("Ben");
    expect(text).not.toContain("ben@example.com");
    expect(text).not.toContain("c-ben");
  });
});

describe("passView", () => {
  const snap = snapshot({ customers: [ann, ben], claims: [confirmed(ben, "08:30", 2)] });

  it("shows the name, slot and status for a valid pass code", () => {
    expect(passView(snap, "pass-ben", NOW)).toMatchObject({ name: "Ben Secret", status: "confirmed", booking: { date: DAY, time: "08:30" } });
  });

  it("gives nothing for an unknown or empty code", () => {
    expect(passView(snap, "nope", NOW)).toBeNull();
    expect(passView(snap, "", NOW)).toBeNull();
  });

  it("does not expose contact details", () => {
    const text = JSON.stringify(passView(snap, "pass-ben", NOW));
    expect(text).not.toContain("ben@example.com");
    expect(text).not.toContain(ben.whatsapp);
  });
});

describe("staffView", () => {
  it("lists every customer with their status, slot and what they owe", () => {
    const view = staffView(snapshot({ customers: [ann, ben], claims: [confirmed(ben, "08:30", 2)] }), NOW);
    const [a, b] = view.customers;
    expect(a).toMatchObject({ id: "c-ann", status: "registered", booking: null });
    expect(a.balance.due).toBe(299); // no deposit paid
    expect(b).toMatchObject({ id: "c-ben", status: "confirmed", booking: { date: DAY, time: "08:30", status: "confirmed" } });
    expect(b.balance.due).toBe(199); // 299 less the 100 deposit
  });

  it("uses the order staff saved at the booth once there is one", () => {
    const paid = { ...ben, order_saved_at: "2027-01-20T08:40:00+07:00", o_all_prints: 3, o_free_prints: 1, o_luxury_frames: 1 };
    const view = staffView(snapshot({ customers: [paid], claims: [confirmed(ben, "08:30", 2)] }), NOW);
    // 299 + 2 extra prints (80) + 1 luxury frame (80) - 100 deposit
    expect(view.customers[0].balance.due).toBe(359);
  });

  it("flags early birds only when a cut-off is set, by when the deposit was sent", () => {
    const settings = [{ key: "early_bird_cutoff", value: "2027-01-07T23:59:59+07:00" }];
    const inTime = { ...confirmed(ben, "08:30", 2), deposit_at: "2027-01-07T23:50:00+07:00" };
    const tooLate = { ...confirmed(ann, "08:45", 3), deposit_at: "2027-01-08T00:10:00+07:00" };
    const early = (claims: Claim[], rows = settings) =>
      staffView(snapshot({ customers: [ann, ben], claims, settings: rows }), NOW).customers.map((c) => c.early_bird);
    expect(early([inTime, tooLate])).toEqual([false, true]);
    expect(early([])).toEqual([false, false]); // registered in time, nothing paid
    expect(early([inTime], [])).toEqual([false, false]);
  });

  it("shows who holds each slot, and counts the slips waiting to be checked", () => {
    const waiting = makeClaim({ row: 3, claim_id: "b-3", customer_id: "c-ann", customer_name: "Ann", date: DAY, time: "08:45", status: "submitted", slip_id: "S-1", hold_until: "" });
    const view = staffView(snapshot({ customers: [ann, ben], claims: [confirmed(ben, "08:30", 2), waiting] }), NOW);
    expect(view.slots.find((s) => s.time === "08:30" && s.date === DAY)).toMatchObject({ state: "confirmed", customer_id: "c-ben", customer_name: "Ben Secret" });
    expect(view.slots.find((s) => s.time === "08:45" && s.date === DAY)).toMatchObject({ state: "submitted", customer_id: "c-ann" });
    expect(view.slips_waiting).toBe(1);
  });
});
