import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { deriveStatus, liveClaimOf, slotStates } from "@/lib/booking";
import { TABS } from "@/lib/schema";
import {
  ServiceError,
  addWalkIn,
  approveClaim,
  bookSlot,
  cancelClaim,
  progress,
  register,
  rejectClaim,
  releaseSlot,
  saveOrder,
  setPhotosSent,
  staffReserve,
  submitSlip,
} from "@/lib/service";
import { SlipError } from "@/lib/slips";
import { loadSnapshot, readSlip, setSheetsApi } from "@/lib/store";
import { FakeSheets } from "./fakeSheets";

const T0 = new Date("2027-01-10T10:00:00+07:00");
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

function jpeg(bytes = 60_000): string {
  const b = randomBytes(bytes);
  b[0] = 0xff;
  b[1] = 0xd8;
  b[2] = 0xff;
  return `data:image/jpeg;base64,${b.toString("base64")}`;
}

async function signUp(name: string) {
  return register(`${name.toLowerCase()}@example.com`, details(name));
}

async function state(customerId: string) {
  const snap = await loadSnapshot({ fresh: true });
  const customer = snap.customers.find((c) => c.id === customerId)!;
  const claim = liveClaimOf(snap.claims, customerId, Date.now());
  return { snap, customer, claim, status: deriveStatus(customer, claim, Date.now()) };
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ServiceError || e instanceof SlipError) return e.code;
    return `other: ${String(e)}`;
  }
  return "no error";
}

const slotState = (snap: Awaited<ReturnType<typeof loadSnapshot>>, time: string) =>
  slotStates(snap.slots, snap.claims, Date.now()).find((s) => s.date === DAY && s.time === time)?.state;

const minutes = (n: number) => vi.setSystemTime(new Date(Date.now() + n * 60_000));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  sheet = new FakeSheets();
  for (const time of ["08:30", "08:45", "09:00"]) sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  sheet.addRow(TABS.slots, [DAY, "09:15", "no"]);
  sheet.addRow(TABS.slots, ["2027-01-05", "08:30", "yes"]); // already in the past
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  setSheetsApi(sheet);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("register", () => {
  it("creates one record per Google account and updates it on a second submit", async () => {
    const first = await signUp("Mya");
    expect(first.source).toBe("web");
    expect(first.pass_code.length).toBeGreaterThanOrEqual(20);
    expect(first.consent_at).not.toBe("");

    const again = await register("MYA@example.com", { ...details("Mya"), whatsapp: "+66000000000" });
    expect(again.id).toBe(first.id);
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.customers.length).toBe(1);
    expect(snap.customers[0].whatsapp).toBe("+66000000000");
    expect(snap.customers[0].pass_code).toBe(first.pass_code);
  });

  it("refuses a new registration when registration is closed", async () => {
    sheet.addRow(TABS.settings, ["registration_open", "no", ""]);
    expect(await codeOf(signUp("Mya"))).toBe("closed");
  });
});

describe("bookSlot", () => {
  it("holds a free slot for 15 minutes", async () => {
    const mya = await signUp("Mya");
    const result = await bookSlot(mya.id, DAY, "08:30", mya.email);
    expect(result.ok).toBe(true);
    const { claim, status } = await state(mya.id);
    expect(status).toBe("slot_held");
    expect(claim?.hold_until).toBe("2027-01-10T10:15:00+07:00");
    expect(claim?.customer_name).toBe("Mya");
  });

  it("gives a slot to exactly one of six people who ask at the same moment", async () => {
    const people = [];
    for (const n of ["A", "B", "C", "D", "E", "F"]) people.push(await signUp(n));
    const results = await Promise.all(people.map((p) => bookSlot(p.id, DAY, "08:30", p.email)));
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.filter((r) => !r.ok && r.reason === "taken").length).toBe(5);

    const snap = await loadSnapshot({ fresh: true });
    const live = snap.claims.filter((c) => c.status === "held");
    expect(live.length).toBe(1);
    expect(snap.claims.filter((c) => c.status === "lost").length).toBe(5);
    expect(slotState(snap, "08:30")).toBe("held");
  });

  it("tells the second person the slot is taken", async () => {
    const mya = await signUp("Mya");
    const htet = await signUp("Htet");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    expect(await bookSlot(htet.id, DAY, "08:30", htet.email)).toEqual({ ok: false, reason: "taken" });
  });

  it.each([
    ["a slot marked closed", DAY, "09:15"],
    ["a time that is not in the Slots tab", DAY, "23:00"],
    ["a slot that has already passed", "2027-01-05", "08:30"],
  ])("refuses %s", async (_label, date, time) => {
    const mya = await signUp("Mya");
    expect(await bookSlot(mya.id, date, time, mya.email)).toEqual({ ok: false, reason: "closed" });
  });

  it("moves an unpaid hold to another slot and frees the first", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    expect((await bookSlot(mya.id, DAY, "08:45", mya.email)).ok).toBe(true);
    const { snap, claim } = await state(mya.id);
    expect(claim?.time).toBe("08:45");
    expect(slotState(snap, "08:30")).toBe("free");
    expect(slotState(snap, "08:45")).toBe("held");
    expect(snap.claims.filter((c) => c.status === "released").length).toBe(1);
  });

  it("leaves one booking when the same person submits two slots at once", async () => {
    const mya = await signUp("Mya");
    await Promise.all([bookSlot(mya.id, DAY, "08:30", mya.email), bookSlot(mya.id, DAY, "08:45", mya.email)]);
    const snap = await loadSnapshot({ fresh: true });
    const live = snap.claims.filter((c) => c.customer_id === mya.id && c.status === "held");
    expect(live.length).toBe(1);
  });

  it("does not let a student move a confirmed slot, but lets staff do it", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    await submitSlip(mya.id, jpeg());
    const { claim } = await state(mya.id);
    await approveClaim(claim!.claim_id, STAFF);

    expect(await bookSlot(mya.id, DAY, "08:45", mya.email)).toEqual({ ok: false, reason: "locked" });
    expect(await codeOf(releaseSlot(mya.id, mya.email))).toBe("locked");

    expect((await staffReserve(mya.id, DAY, "08:45", STAFF, false)).ok).toBe(true);
    const after = await state(mya.id);
    expect(after.claim?.time).toBe("08:45");
    expect(after.status).toBe("confirmed");
  });
});

describe("holds that run out", () => {
  it("frees the slot for someone else, and refuses the late slip", async () => {
    const mya = await signUp("Mya");
    const htet = await signUp("Htet");
    await bookSlot(mya.id, DAY, "08:30", mya.email);

    minutes(16);
    expect((await state(mya.id)).status).toBe("registered");
    expect((await bookSlot(htet.id, DAY, "08:30", htet.email)).ok).toBe(true);

    const slipsBefore = sheet.tabs.get(TABS.slips)!.length;
    expect(await codeOf(submitSlip(mya.id, jpeg()))).toBe("no_hold");
    expect(sheet.tabs.get(TABS.slips)!.length).toBe(slipsBefore);
    expect((await state(htet.id)).status).toBe("slot_held");
  });
});

describe("submitSlip", () => {
  it("stores the slip and keeps the slot past the hold time", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    const upload = jpeg(109_614);
    await submitSlip(mya.id, upload);

    minutes(60);
    const { claim, status } = await state(mya.id);
    expect(status).toBe("slip_submitted");
    const stored = await readSlip(claim!.slip_id);
    expect(stored?.toString("base64")).toBe(upload.split(",")[1]);
  });

  it.each([
    ["a PNG", () => `data:image/png;base64,${randomBytes(2_000).toString("base64")}`, "not_jpeg"],
    ["an image over the size cap", () => jpeg(300_001), "too_large"],
    ["something that is not an image", () => "hello", "invalid"],
  ])("refuses %s before writing anything", async (_label, make, code) => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    const writes = sheet.writes;
    expect(await codeOf(submitSlip(mya.id, make()))).toBe(code);
    expect(sheet.writes).toBe(writes);
    expect((await state(mya.id)).status).toBe("slot_held");
  });

  it("refuses a slip from someone who has no slot", async () => {
    const mya = await signUp("Mya");
    expect(await codeOf(submitSlip(mya.id, jpeg()))).toBe("no_hold");
  });
});

describe("staff decisions", () => {
  async function submitted(name: string, time = "08:30") {
    const c = await signUp(name);
    await bookSlot(c.id, DAY, time, c.email);
    await submitSlip(c.id, jpeg());
    return { customer: c, claim: (await state(c.id)).claim! };
  }

  it("confirms a booking on approval and records who approved it", async () => {
    const { customer, claim } = await submitted("Mya");
    await approveClaim(claim.claim_id, STAFF);
    const after = await state(customer.id);
    expect(after.status).toBe("confirmed");
    expect(after.claim?.decided_by).toBe(STAFF);
  });

  it("keeps the slot for 24 hours after a rejection, with the reason, until a new slip arrives", async () => {
    const { customer, claim } = await submitted("Mya");
    await rejectClaim(claim.claim_id, "Amount is 50, not 100", STAFF);

    let after = await state(customer.id);
    expect(after.status).toBe("slip_rejected");
    expect(after.claim?.reject_reason).toBe("Amount is 50, not 100");
    expect(after.claim?.hold_until).toBe("2027-01-11T10:00:00+07:00");

    minutes(60);
    await submitSlip(customer.id, jpeg());
    after = await state(customer.id);
    expect(after.status).toBe("slip_submitted");
    expect(after.claim?.reject_reason).toBe("");
  });

  it("frees the slot when a booking is cancelled", async () => {
    const { customer, claim } = await submitted("Mya");
    await cancelClaim(claim.claim_id, STAFF);
    const after = await state(customer.id);
    expect(after.status).toBe("registered");
    expect(slotState(after.snap, "08:30")).toBe("free");
  });

  it("will not approve a booking whose slot has gone to someone else", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    const stale = (await state(mya.id)).claim!;
    minutes(16);
    const htet = await signUp("Htet");
    await bookSlot(htet.id, DAY, "08:30", htet.email);
    expect(await codeOf(approveClaim(stale.claim_id, STAFF))).toBe("not_live");
  });

  it("lets staff reserve a slot as already paid, even one closed to students", async () => {
    const walkIn = await addWalkIn({ ...details("Namfon"), email: "" }, STAFF);
    expect(walkIn.source).toBe("walk-in");
    const result = await staffReserve(walkIn.id, DAY, "09:15", STAFF, true);
    expect(result.ok).toBe(true);
    expect((await state(walkIn.id)).status).toBe("confirmed");
  });
});

describe("the day itself", () => {
  it("moves a customer through check-in, shooting and done, and can step back", async () => {
    const mya = await signUp("Mya");
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);

    await progress(mya.id, "arrive", STAFF);
    expect((await state(mya.id)).status).toBe("arrived");
    await progress(mya.id, "start", STAFF);
    expect((await state(mya.id)).status).toBe("shooting");
    await progress(mya.id, "done", STAFF);
    expect((await state(mya.id)).status).toBe("done");
    await progress(mya.id, "undo", STAFF);
    expect((await state(mya.id)).status).toBe("shooting");
  });

  it("marks a no-show and can take it back", async () => {
    const mya = await signUp("Mya");
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);
    await progress(mya.id, "no_show", STAFF);
    expect((await state(mya.id)).status).toBe("no_show");
    await progress(mya.id, "undo", STAFF);
    expect((await state(mya.id)).status).toBe("confirmed");
  });

  it("works out 199 ฿ to pay for a confirmed customer and 299 ฿ for a walk-in", async () => {
    const order = { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0 };
    const mya = await signUp("Mya");
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);
    const paid = await saveOrder(mya.id, { ...order, note: "", balance_paid: 199 }, STAFF);
    expect(paid.balance_due).toBe(199);
    expect(paid.balance_paid).toBe(199);
    expect(paid.paid_at).not.toBe("");

    const walkIn = await addWalkIn({ ...details("Walk"), email: "" }, STAFF);
    const unpaid = await saveOrder(walkIn.id, { ...order, note: "pays later", balance_paid: 0 }, STAFF);
    expect(unpaid.balance_due).toBe(299);
    expect(unpaid.paid_at).toBe("");
    expect(unpaid.o_note).toBe("pays later");
  });

  it("keeps the moment a payment was first saved when the order is saved again later", async () => {
    const order = { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0 };
    const mya = await signUp("Mya");
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);
    const first = await saveOrder(mya.id, { ...order, note: "", balance_paid: 199 }, STAFF);
    vi.setSystemTime(new Date(Date.now() + 26 * 3600_000)); // the next day: one more print is added
    const again = await saveOrder(mya.id, { ...order, all_prints: 2, note: "", balance_paid: 239 }, STAFF);
    expect(again.paid_at).toBe(first.paid_at);
    expect(again.order_saved_at).not.toBe(first.order_saved_at);
    // nothing paid after all: there is no payment, so no moment either
    expect((await saveOrder(mya.id, { ...order, note: "", balance_paid: 0 }, STAFF)).paid_at).toBe("");
  });

  it("lets the photo team mark the photos as sent by hand, and take the mark off again", async () => {
    const mya = await signUp("Mya");
    const marked = await setPhotosSent(mya.id, true, STAFF);
    expect(marked.photo_email_sent_at).toBe("2027-01-10T10:00:00+07:00");
    expect(marked.photo_email_sent_by).toBe(STAFF);
    expect((await state(mya.id)).customer.photo_email_sent_by).toBe(STAFF);

    const cleared = await setPhotosSent(mya.id, false, STAFF);
    expect(cleared.photo_email_sent_at).toBe("");
    expect((await state(mya.id)).customer.photo_email_sent_at).toBe("");
    expect((await state(mya.id)).customer.photo_email_sent_by).toBe("");
  });

  it("a new booking starts with no reminder noted, also after a move", async () => {
    const mya = await signUp("Mya");
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);
    const row = sheet.findRow(TABS.bookings, "customer_id", mya.id);
    const header = sheet.tabs.get(TABS.bookings)![0];
    await sheet.updateCells(TABS.bookings, row, [{ col: header.indexOf("reminder_status"), value: "sent" }]);

    await staffReserve(mya.id, DAY, "08:45", STAFF, true);
    const { claim } = await state(mya.id);
    expect(claim?.time).toBe("08:45");
    expect(claim?.reminder_status).toBe("");
    expect(claim?.reminder_at).toBe("");
  });
});

describe("limits that stop one account filling the sheet", () => {
  it("refuses an 11th slip from the same customer, before writing anything", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    for (let i = 0; i < 10; i++) await submitSlip(mya.id, jpeg(2_000));

    const writes = sheet.writes;
    expect(await codeOf(submitSlip(mya.id, jpeg(2_000)))).toBe("too_many");
    expect(sheet.writes).toBe(writes);
    expect((await state(mya.id)).status).toBe("slip_submitted");
  });

  it("does not count another customer's slips", async () => {
    const mya = await signUp("Mya");
    const htet = await signUp("Htet");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    await bookSlot(htet.id, DAY, "08:45", htet.email);
    for (let i = 0; i < 10; i++) await submitSlip(mya.id, jpeg(2_000));

    await submitSlip(htet.id, jpeg(2_000));
    expect((await state(htet.id)).status).toBe("slip_submitted");
  });

  it("refuses a student's 41st slot change, and still lets staff place them", async () => {
    const mya = await signUp("Mya");
    for (let i = 0; i < 40; i++) {
      const r = await bookSlot(mya.id, DAY, i % 2 ? "08:45" : "08:30", mya.email);
      expect(r.ok).toBe(true);
    }

    const writes = sheet.writes;
    expect(await codeOf(bookSlot(mya.id, DAY, "09:00", mya.email))).toBe("too_many");
    expect(sheet.writes).toBe(writes);
    expect((await state(mya.id)).claim?.time).toBe("08:45");

    const placed = await staffReserve(mya.id, DAY, "09:00", STAFF, false);
    expect(placed.ok).toBe(true);
    expect((await state(mya.id)).claim?.time).toBe("09:00");
  });
});
