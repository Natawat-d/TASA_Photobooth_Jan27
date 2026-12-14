// The outdoor session: a second product with its own slots, price and deposit.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveClaimOf, slotStates, winnerFor } from "@/lib/booking";
import { buildConfirmEmail, buildRejectEmail, buildReminderEmail } from "@/lib/email";
import { TABS } from "@/lib/schema";
import { approveClaim, bookSlot, register, saveOrder, staffReserve } from "@/lib/service";
import { parseSettings } from "@/lib/settings";
import { loadSnapshot, setSheetsApi, type Snapshot } from "@/lib/store";
import { myView, passView, slotsView, staffView } from "@/lib/view";
import type { Claim, Customer, Slot } from "@/lib/types";
import { FakeSheets } from "./fakeSheets";
import { makeClaim, makeCustomer } from "./factories";

const T0 = new Date("2027-01-10T10:00:00+07:00");
const NOW = T0.getTime();
const DAY = "2027-01-20";
const FUTURE = "2027-01-10T10:10:00+07:00";
const STAFF = "staff@example.com";

describe("who has a slot, with two products", () => {
  const studio = { product: "studio", date: DAY, time: "08:30" } as const;
  const outdoor = { product: "outdoor", date: DAY, time: "08:30" } as const;

  it("keeps the studio and the outdoor slot at the same time apart", () => {
    const claims = [
      makeClaim({ ...studio, row: 2, claim_id: "in", customer_id: "c1", status: "confirmed" }),
      makeClaim({ ...outdoor, row: 3, claim_id: "out", customer_id: "c2", status: "confirmed" }),
    ];
    expect(winnerFor(claims, studio, NOW)?.claim_id).toBe("in");
    expect(winnerFor(claims, outdoor, NOW)?.claim_id).toBe("out");
    // Neither lost to the other: both customers have their booking.
    expect(liveClaimOf(claims, "c1", NOW)?.claim_id).toBe("in");
    expect(liveClaimOf(claims, "c2", NOW)?.claim_id).toBe("out");
  });

  it("leaves the outdoor slot free when only the studio one is booked", () => {
    const slots: Slot[] = [
      { ...studio, open: true },
      { ...outdoor, open: true },
    ];
    const states = slotStates(slots, [makeClaim({ ...studio, status: "confirmed" })], NOW);
    expect(states.map((s) => [s.product, s.state])).toEqual([
      ["studio", "confirmed"],
      ["outdoor", "free"],
    ]);
  });

  it("still gives one outdoor slot to the first of two people", () => {
    const claims = [
      makeClaim({ ...outdoor, row: 5, claim_id: "late", customer_id: "c2", status: "held", hold_until: FUTURE }),
      makeClaim({ ...outdoor, row: 3, claim_id: "first", customer_id: "c1", status: "held", hold_until: FUTURE }),
    ];
    expect(winnerFor(claims, outdoor, NOW)?.claim_id).toBe("first");
    expect(liveClaimOf(claims, "c2", NOW)).toBeNull();
  });
});

// ── against the sheet ───────────────────────────────────────────────────────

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
const mine = async (customerId: string) => liveClaimOf((await loadSnapshot({ fresh: true })).claims, customerId, Date.now());

describe("booking the outdoor session", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    sheet = new FakeSheets();
    sheet.addRow(TABS.slots, [DAY, "08:30", "yes"]); // a row from before the product column: studio
    sheet.addRow(TABS.slots, [DAY, "08:50", "yes", "studio"]);
    sheet.addRow(TABS.slots, [DAY, "08:30", "yes", "outdoor"]);
    sheet.addRow(TABS.slots, [DAY, "09:10", "yes", "Outdoor "]);
    sheet.addRow(TABS.slots, [DAY, "09:30", "yes", "garden"]); // a word the site does not know
    sheet.addRow(TABS.slots, [DAY, "08:30", "no", "outdoor"]); // the same outdoor slot typed twice
    sheet.addRow(TABS.settings, ["outdoor_open", "yes", ""]);
    sheet.addRow(TABS.staff, [STAFF, "Staff"]);
    setSheetsApi(sheet);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads each slot row with its product, and leaves out a row it cannot place", async () => {
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.slots.map((s) => `${s.product} ${s.time} ${s.open ? "open" : "closed"}`)).toEqual([
      "studio 08:30 open",
      "outdoor 08:30 open",
      "studio 08:50 open",
      "outdoor 09:10 open",
    ]);
  });

  it("lets two people book the studio and the outdoor slot at the same time", async () => {
    const ann = await signUp("Ann");
    const ben = await signUp("Ben");
    expect((await bookSlot(ann.id, DAY, "08:30", ann.email)).ok).toBe(true);
    const out = await bookSlot(ben.id, DAY, "08:30", ben.email, { product: "outdoor" });
    expect(out.ok).toBe(true);
    expect((await mine(ann.id))?.product).toBe("studio");
    expect((await mine(ben.id))?.product).toBe("outdoor");
  });

  it("writes the product into the Bookings tab", async () => {
    const ben = await signUp("Ben");
    await bookSlot(ben.id, DAY, "09:10", ben.email, { product: "outdoor" });
    const rows = sheet.tabs.get(TABS.bookings)!;
    const col = rows[0].indexOf("product");
    expect(col).toBeGreaterThan(-1);
    expect(rows[1][col]).toBe("outdoor");
  });

  it("tells the second person an outdoor slot is taken", async () => {
    const ann = await signUp("Ann");
    const ben = await signUp("Ben");
    await bookSlot(ann.id, DAY, "09:10", ann.email, { product: "outdoor" });
    expect(await bookSlot(ben.id, DAY, "09:10", ben.email, { product: "outdoor" })).toEqual({ ok: false, reason: "taken" });
  });

  it("refuses a time that only the other product has", async () => {
    const ann = await signUp("Ann");
    expect(await bookSlot(ann.id, DAY, "08:50", ann.email, { product: "outdoor" })).toEqual({ ok: false, reason: "closed" });
    expect(await bookSlot(ann.id, DAY, "09:10", ann.email)).toEqual({ ok: false, reason: "closed" });
  });

  it("keeps one booking per person: choosing outdoor gives the studio slot back", async () => {
    const ann = await signUp("Ann");
    const ben = await signUp("Ben");
    await bookSlot(ann.id, DAY, "08:30", ann.email);
    expect((await bookSlot(ann.id, DAY, "08:30", ann.email, { product: "outdoor" })).ok).toBe(true);
    expect((await mine(ann.id))?.product).toBe("outdoor");
    // The studio slot is free again for someone else.
    expect((await bookSlot(ben.id, DAY, "08:30", ben.email)).ok).toBe(true);
  });

  it("does not let students book outdoor while the outdoor session is closed, but staff still can", async () => {
    sheet.tabs.get(TABS.settings)!.find((r) => r[0] === "outdoor_open")![1] = "no";
    const ann = await signUp("Ann");
    expect(await bookSlot(ann.id, DAY, "09:10", ann.email, { product: "outdoor" })).toEqual({ ok: false, reason: "closed" });
    expect((await staffReserve(ann.id, DAY, "09:10", STAFF, true, "outdoor")).ok).toBe(true);
    expect(await mine(ann.id)).toMatchObject({ product: "outdoor", status: "confirmed" });
  });

  it("keeps the product on the booking when staff approve it", async () => {
    const ann = await signUp("Ann");
    const held = await bookSlot(ann.id, DAY, "09:10", ann.email, { product: "outdoor" });
    if (!held.ok) throw new Error("not held");
    sheet.tabs.get(TABS.bookings)![1][sheet.tabs.get(TABS.bookings)![0].indexOf("status")] = "submitted";
    const { claim } = await approveClaim(held.claim.claim_id, STAFF);
    expect(claim).toMatchObject({ product: "outdoor", status: "confirmed" });
  });

  it("leaves one booking when the same person asks for a studio and an outdoor slot at the same moment", async () => {
    const ann = await signUp("Ann");
    await Promise.all([bookSlot(ann.id, DAY, "08:50", ann.email), bookSlot(ann.id, DAY, "09:10", ann.email, { product: "outdoor" })]);
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.claims.filter((c) => c.customer_id === ann.id && c.status === "held").length).toBe(1);
  });

  it("works out what an outdoor customer still owes at the booth from the outdoor price and deposit", async () => {
    const settingsTab = sheet.tabs.get(TABS.settings)!;
    for (const [key, value] of [["package_price", "299"], ["deposit_amount", "150"], ["outdoor_price", "599"], ["outdoor_deposit", "200"]]) sheet.addRow(TABS.settings, [key, value, ""]);
    expect(settingsTab.length).toBeGreaterThan(4);
    const ann = await signUp("Ann");
    await staffReserve(ann.id, DAY, "09:10", STAFF, true, "outdoor");
    const order = { all_prints: 0, free_prints: 0, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 0 };
    const saved = await saveOrder(ann.id, { ...order, note: "", balance_paid: 0 }, STAFF);
    // 599 + one luxury frame 80 - the outdoor deposit 200. With the studio price it would be 299 + 80 - 150 = 229.
    expect(saved.balance_due).toBe(479);
  });

  // A slip pays one session's deposit. Changing session afterwards would leave the wrong amount paid.
  describe("after the slip is sent", () => {
    const cell = (tab: string, column: string, value: string) => {
      const rows = sheet.tabs.get(tab)!;
      rows[1][rows[0].indexOf(column)] = value;
    };
    const paidForStudio = async () => {
      const ann = await signUp("Ann");
      const held = await bookSlot(ann.id, DAY, "08:30", ann.email);
      if (!held.ok) throw new Error("not held");
      cell(TABS.bookings, "status", "submitted");
      cell(TABS.bookings, "slip_id", "S-ann");
      return ann;
    };

    it("does not let the student change to a session with another deposit", async () => {
      sheet.addRow(TABS.settings, ["outdoor_deposit", "200", ""]);
      const ann = await paidForStudio();
      expect(await bookSlot(ann.id, DAY, "09:10", ann.email, { product: "outdoor" })).toEqual({ ok: false, reason: "paid_other" });
      expect(await mine(ann.id)).toMatchObject({ product: "studio", time: "08:30", status: "submitted" });
    });

    it("still lets them change the time within the session they paid for", async () => {
      sheet.addRow(TABS.settings, ["outdoor_deposit", "200", ""]);
      const ann = await paidForStudio();
      expect((await bookSlot(ann.id, DAY, "08:50", ann.email)).ok).toBe(true);
      expect(await mine(ann.id)).toMatchObject({ product: "studio", time: "08:50", status: "submitted", slip_id: "S-ann" });
    });

    it("lets them change session when the two deposits are the same", async () => {
      const ann = await paidForStudio();
      expect((await bookSlot(ann.id, DAY, "09:10", ann.email, { product: "outdoor" })).ok).toBe(true);
      expect(await mine(ann.id)).toMatchObject({ product: "outdoor", time: "09:10", status: "submitted", slip_id: "S-ann" });
    });

    it("lets staff move them to the other session whatever the deposits are", async () => {
      sheet.addRow(TABS.settings, ["outdoor_deposit", "200", ""]);
      const ann = await paidForStudio();
      expect((await staffReserve(ann.id, DAY, "09:10", STAFF, false, "outdoor")).ok).toBe(true);
      expect(await mine(ann.id)).toMatchObject({ product: "outdoor", status: "submitted" });
    });
  });
});

// ── what the pages are given ────────────────────────────────────────────────

function snapshot(over: { settings?: Record<string, string>; slots?: Slot[]; customers?: Customer[]; claims?: Claim[] } = {}): Snapshot {
  return {
    fetchedAt: NOW,
    settings: parseSettings(Object.entries(over.settings ?? {}).map(([key, value]) => ({ key, value }))),
    slots: over.slots ?? [
      { product: "studio", date: DAY, time: "08:30", open: true },
      { product: "studio", date: DAY, time: "08:50", open: true },
      { product: "outdoor", date: DAY, time: "08:30", open: true },
      { product: "outdoor", date: "2027-01-21", time: "09:10", open: true },
    ],
    staff: new Set([STAFF]),
    customers: over.customers ?? [],
    claims: over.claims ?? [],
    customerCols: new Map(),
    claimCols: new Map(),
    slipCounts: new Map(),
    choices: [],
    queue: [],
    queueEnd: 1,
    stations: [],
  };
}

const PRICES = { package_price: "299", deposit_amount: "150", outdoor_open: "yes", outdoor_price: "450", outdoor_deposit: "200", outdoor_description: "On the lawn" };
const ann = makeCustomer({ id: "c-ann", email: "ann@example.com", name: "Ann", row: 2, pass_code: "pass-ann" });
const ben = makeCustomer({ id: "c-ben", email: "ben@example.com", name: "Ben", row: 3, pass_code: "pass-ben" });
const outdoorClaim = (customer: Customer, over: Partial<Claim> = {}) =>
  makeClaim({ row: 2, claim_id: "b-out", customer_id: customer.id, customer_name: customer.name, product: "outdoor", date: DAY, time: "08:30", status: "confirmed", hold_until: "", ...over });

describe("the slot picker", () => {
  it("offers each product with its price, its deposit and its own days", () => {
    const view = slotsView(snapshot({ settings: PRICES, customers: [ann] }), "c-ann", NOW);
    expect(view.products.map((p) => [p.id, p.name, p.price, p.deposit])).toEqual([
      ["studio", "Studio session", 299, 150],
      ["outdoor", "Outdoor session", 450, 200],
    ]);
    expect(view.products[0].days.map((d) => [d.date, d.slots.map((s) => s.time)])).toEqual([[DAY, ["08:30", "08:50"]]]);
    expect(view.products[1].days.map((d) => [d.date, d.slots.map((s) => s.time)])).toEqual([
      [DAY, ["08:30"]],
      ["2027-01-21", ["09:10"]],
    ]);
    expect(view.products[1].description).toBe("On the lawn");
  });

  it("marks a slot as taken only in its own product", () => {
    const view = slotsView(snapshot({ settings: PRICES, customers: [ann, ben], claims: [outdoorClaim(ben)] }), "c-ann", NOW);
    expect(view.products[0].days[0].slots[0].state).toBe("free");
    expect(view.products[1].days[0].slots[0].state).toBe("taken");
    const own = slotsView(snapshot({ settings: PRICES, customers: [ann, ben], claims: [outdoorClaim(ben)] }), "c-ben", NOW);
    expect(own.products[1].days[0].slots[0].state).toBe("mine");
  });

  it("does not show the outdoor session while it is closed", () => {
    const view = slotsView(snapshot({ settings: { ...PRICES, outdoor_open: "no" }, customers: [ann] }), "c-ann", NOW);
    expect(view.products.map((p) => p.id)).toEqual(["studio"]);
  });

  it("does not show a product that has no slot left to book", () => {
    const view = slotsView(snapshot({ settings: PRICES, customers: [ann], slots: [{ product: "studio", date: DAY, time: "08:30", open: true }] }), "c-ann", NOW);
    expect(view.products.map((p) => p.id)).toEqual(["studio"]);
  });
});

describe("a customer with an outdoor booking", () => {
  const snap = snapshot({ settings: PRICES, customers: [ann, ben], claims: [outdoorClaim(ann), makeClaim({ row: 3, claim_id: "b-in", customer_id: "c-ben", date: DAY, time: "08:30", status: "confirmed" })] });

  it("sees the outdoor session, its price and its deposit on their own page", () => {
    const view = myView(snap, "ann@example.com", NOW);
    expect(view.booking).toMatchObject({ product: "outdoor", product_label: "Outdoor session", time: "08:30" });
    expect(view.product).toMatchObject({ id: "outdoor", price: 450, deposit: 200 });
    expect(view.estimate).toMatchObject({ total: 450, deposit: 200, due: 250 });
  });

  it("is told about both products while they have no slot yet", () => {
    const view = myView(snapshot({ settings: PRICES, customers: [ann] }), "ann@example.com", NOW);
    expect(view.product).toMatchObject({ id: "studio", price: 299, deposit: 150 });
    expect(view.products.map((p) => p.id)).toEqual(["studio", "outdoor"]);
    expect(view.estimate).toMatchObject({ total: 299 });
  });

  it("has the product on the booth pass", () => {
    expect(passView(snap, "pass-ann", NOW)?.booking).toMatchObject({ product: "outdoor", product_label: "Outdoor session" });
    expect(passView(snap, "pass-ben", NOW)?.booking).toMatchObject({ product: "studio", product_label: "Studio session" });
  });

  it("names the session on a booking only where there is a choice of two", () => {
    // Outdoor is open: every booking says which session it is.
    expect(myView(snap, "ann@example.com", NOW).booking?.product_note).toBe("Outdoor session");
    expect(myView(snap, "ben@example.com", NOW).booking?.product_note).toBe("Studio session");
    expect(passView(snap, "pass-ben", NOW)?.booking?.product_note).toBe("Studio session");
    // A team that offers the studio only: nothing changes on their pages.
    const studioOnly = snapshot({ customers: [ben], claims: [makeClaim({ row: 3, claim_id: "b-in", customer_id: "c-ben", date: DAY, time: "08:30", status: "confirmed" })] });
    expect(myView(studioOnly, "ben@example.com", NOW).booking?.product_note).toBe("");
    expect(passView(studioOnly, "pass-ben", NOW)?.booking?.product_note).toBe("");
    // An outdoor booking keeps its name even after the team closes outdoor to new bookings.
    const closedLater = snapshot({ settings: { ...PRICES, outdoor_open: "no" }, customers: [ann], claims: [outdoorClaim(ann)] });
    expect(myView(closedLater, "ann@example.com", NOW).booking?.product_note).toBe("Outdoor session");
  });

  it("is shown to staff with the outdoor price on the balance", () => {
    const view = staffView(snap, NOW);
    const a = view.customers.find((c) => c.id === "c-ann")!;
    const b = view.customers.find((c) => c.id === "c-ben")!;
    expect(a.booking?.product).toBe("outdoor");
    expect(a.balance).toMatchObject({ total: 450, deposit: 200, due: 250 });
    expect(a.balance.lines[0]).toMatchObject({ label: "Outdoor package", amount: 450 });
    expect(b.balance).toMatchObject({ total: 299, deposit: 150, due: 149 });
  });

  it("starts the order of an outdoor customer without a free print: the outdoor session has none", () => {
    const wants = { extra_prints: 1 };
    const both = snapshot({
      settings: PRICES,
      customers: [{ ...ann, ...wants }, { ...ben, ...wants }],
      claims: [outdoorClaim(ann), makeClaim({ row: 3, claim_id: "b-in", customer_id: "c-ben", date: DAY, time: "08:30", status: "confirmed" })],
    });
    const view = staffView(both, NOW);
    expect(view.customers.find((c) => c.id === "c-ann")!.order).toMatchObject({ all_prints: 1, free_prints: 0 });
    expect(view.customers.find((c) => c.id === "c-ben")!.order).toMatchObject({ all_prints: 2, free_prints: 1 });
    // The one print they asked for is charged either way.
    expect(view.customers.find((c) => c.id === "c-ann")!.balance.total).toBe(450 + 40);
    expect(myView(both, "ann@example.com", NOW).estimate).toMatchObject({ total: 450 + 40 });
  });

  it("is in the staff schedule under the outdoor slot, not the studio one", () => {
    const slots = staffView(snap, NOW).slots;
    expect(slots.find((s) => s.product === "outdoor" && s.date === DAY && s.time === "08:30")?.customer_id).toBe("c-ann");
    expect(slots.find((s) => s.product === "studio" && s.date === DAY && s.time === "08:30")?.customer_id).toBe("c-ben");
  });
});

describe("emails about an outdoor booking", () => {
  const settings = parseSettings([]);
  const claim = outdoorClaim(ann);
  const BASE = "https://booth.example";

  it("say which session it is", () => {
    expect(buildConfirmEmail(settings, ann, claim, BASE).text).toContain("Outdoor session");
    expect(buildRejectEmail(settings, ann, claim, "Amount is wrong", BASE).text).toContain("Outdoor session");
    expect(buildReminderEmail(settings, ann, claim, BASE, 30).text).toContain("Outdoor session");
  });

  it("say studio for a studio booking, and leave no placeholder unfilled", () => {
    const text = buildConfirmEmail(settings, ann, makeClaim({ status: "confirmed" }), BASE).text;
    expect(text).toContain("Studio session");
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it("fill {product} in a text the team wrote themselves", () => {
    const own = parseSettings([{ key: "email_confirm_subject", value: "{product} booked: {day} {time}" }]);
    expect(buildConfirmEmail(own, ann, claim, BASE).subject).toBe("Outdoor session booked: Wed 20 Jan 8:30 AM");
  });
});
