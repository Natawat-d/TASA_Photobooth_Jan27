// The deposit is what makes a booking: it brings the reference number and the Early Bird offer,
// and nobody who registered online is checked in without it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { earlyBirdOf, newRefNo, staffLink } from "@/lib/deposit";
import { buildConfirmEmail, buildReminderEmail } from "@/lib/email";
import { TABS } from "@/lib/schema";
import { ServiceError, addWalkIn, approveClaim, bookSlot, cancelClaim, progress, register, rejectClaim, staffReserve, submitSlip } from "@/lib/service";
import { SETTING_DEFS, parseSettings, upgradedDefault } from "@/lib/settings";
import { matchesQuery } from "@/lib/staffList";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { myView, passView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";
import { makeClaim } from "./factories";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const CUTOFF = "2027-01-10T23:59:59+07:00";
const REF = /^TS-\d{6}$/;
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1), 0xff, 0xd9]).toString("base64")}`;

let sheet: FakeSheets;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const signUp = (name: string) => register(mail(name), details(name));
const fresh = () => loadSnapshot({ fresh: true });
const staffSees = async (id: string) => staffView(await fresh(), Date.now()).customers.find((c) => c.id === id)!;
const theySee = async (name: string) => myView(await fresh(), mail(name), Date.now());
const codeOf = async (p: Promise<unknown>) => p.then(() => "no error", (e) => (e instanceof ServiceError ? e.code : `other: ${e}`));

/** Books a slot as a student and sends a slip; gives the claim back. */
async function pay(id: string, name: string, time: string) {
  const booked = await bookSlot(id, DAY, time, mail(name));
  if (!booked.ok) throw new Error(`not booked: ${booked.reason}`);
  return submitSlip(id, JPEG);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-10T10:00:00+07:00");
  sheet = new FakeSheets();
  sheet.addRow(TABS.settings, ["early_bird_cutoff", CUTOFF, ""]);
  for (const time of ["08:30", "08:50", "09:10", "09:30"]) sheet.addRow(TABS.slots, [DAY, time, "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("the reference number", () => {
  it("is given when the slip is approved, and not before", async () => {
    const ann = await signUp("Ann");
    const claim = await pay(ann.id, "Ann", "08:30");
    expect((await theySee("Ann")).booking?.ref_no).toBe("");
    expect((await staffSees(ann.id)).booking?.ref_no).toBe("");

    const approved = await approveClaim(claim.claim_id, STAFF);
    expect(approved.claim.ref_no).toMatch(REF);
    expect((await theySee("Ann")).booking?.ref_no).toBe(approved.claim.ref_no);
    expect((await staffSees(ann.id)).booking?.ref_no).toBe(approved.claim.ref_no);
    expect(passView(await fresh(), ann.pass_code, Date.now())?.booking?.ref_no).toBe(approved.claim.ref_no);
  });

  it("is given when staff mark the deposit as paid, and not when they only hold a slot", async () => {
    const ann = await signUp("Ann");
    await staffReserve(ann.id, DAY, "08:30", STAFF, false);
    expect((await fresh()).claims[0].ref_no).toBe("");
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    expect((await staffSees(ann.id)).booking?.ref_no).toMatch(REF);
  });

  it("is given on the same slot when staff confirm a held one whose deposit came another way", async () => {
    const ann = await signUp("Ann");
    const booked = await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    if (!booked.ok) throw new Error(booked.reason);
    await approveClaim(booked.claim.claim_id, STAFF);
    const seen = await staffSees(ann.id);
    expect(seen.booking).toMatchObject({ time: "08:30", status: "confirmed" });
    expect(seen.booking?.ref_no).toMatch(REF);
    expect([seen.early_bird, seen.needs_deposit]).toEqual([true, false]);
  });

  it("goes with the booking: a cancelled one is not found by its number, and does not let them in", async () => {
    const ann = await signUp("Ann");
    const { claim } = await approveClaim((await pay(ann.id, "Ann", "08:30")).claim_id, STAFF);
    await cancelClaim(claim.claim_id, STAFF);
    const seen = await staffSees(ann.id);
    expect(matchesQuery(seen, claim.ref_no)).toBe(false);
    expect(seen.needs_deposit).toBe(true);
  });

  it("stays the same when the slot is moved or the approval is pressed twice", async () => {
    const ann = await signUp("Ann");
    const claim = await pay(ann.id, "Ann", "08:30");
    const ref = (await approveClaim(claim.claim_id, STAFF)).claim.ref_no;
    expect((await approveClaim(claim.claim_id, STAFF)).claim.ref_no).toBe(ref);
    await staffReserve(ann.id, DAY, "09:10", STAFF, true);
    expect((await staffSees(ann.id)).booking).toMatchObject({ time: "09:10", ref_no: ref });
  });

  it("is never one that another booking has", () => {
    const tries = ["111111", "111111", "222222"];
    const claims = [makeClaim({ ref_no: "TS-111111" })];
    expect(newRefNo(claims, () => Number(tries.shift()))).toBe("TS-222222");
  });

  it("is in the confirmation email and the reminder", async () => {
    const ann = await signUp("Ann");
    const { claim, customer, settings } = await approveClaim((await pay(ann.id, "Ann", "08:30")).claim_id, STAFF);
    expect(buildConfirmEmail(settings, customer, claim, "https://site.example").text).toContain(claim.ref_no);
    expect(buildReminderEmail(settings, customer, claim, "https://site.example", 30).text).toContain(claim.ref_no);
  });

  it("finds the customer however staff type it", async () => {
    const ann = await signUp("Ann");
    const ben = await signUp("Ben");
    await approveClaim((await pay(ann.id, "Ann", "08:30")).claim_id, STAFF);
    const a = await staffSees(ann.id);
    const b = await staffSees(ben.id);
    const no = a.booking!.ref_no.slice(3);
    for (const typed of [`TS-${no}`, `ts-${no}`, `TS${no}`, `ts ${no}`, no, `${no.slice(0, 3)} ${no.slice(3)}`, `${no.slice(0, 3)}-${no.slice(3)}`]) {
      expect([typed, matchesQuery(a, typed), matchesQuery(b, typed)]).toEqual([typed, true, false]);
    }
  });

  it("is what the QR code carries once there is one; before that, the pass", () => {
    expect(staffLink("https://site.example", "pass-code", "TS-123456")).toBe("https://site.example/staff?ref=TS-123456");
    expect(staffLink("https://site.example", "pass/code", "")).toBe("https://site.example/staff?pass=pass%2Fcode");
  });
});

describe("Early Bird", () => {
  it("is not given for registering alone, nor for a slot that is not paid", async () => {
    const ann = await signUp("Ann");
    expect((await staffSees(ann.id)).early_bird).toBe(false);
    await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    expect((await staffSees(ann.id)).early_bird).toBe(false);
    expect((await theySee("Ann")).early_bird.state).toBe("open"); // they still can
  });

  it("is given when the deposit was sent in time, also when staff approve it after the cut-off", async () => {
    const ann = await signUp("Ann");
    at("2027-01-10T23:50:00+07:00");
    const claim = await pay(ann.id, "Ann", "08:30");
    expect((await theySee("Ann")).early_bird.state).toBe("waiting");
    expect((await staffSees(ann.id)).early_bird).toBe(false);
    at("2027-01-11T09:00:00+07:00");
    await approveClaim(claim.claim_id, STAFF);
    expect((await staffSees(ann.id)).early_bird).toBe(true);
    expect((await theySee("Ann")).early_bird.state).toBe("yes");
    // Moving them later does not take it away.
    await staffReserve(ann.id, DAY, "09:10", STAFF, true);
    expect((await staffSees(ann.id)).early_bird).toBe(true);
  });

  it("is not given when they registered in time but paid too late", async () => {
    const ann = await signUp("Ann");
    at("2027-01-11T00:10:00+07:00");
    expect((await theySee("Ann")).early_bird.state).toBe("none");
    await approveClaim((await pay(ann.id, "Ann", "08:30")).claim_id, STAFF);
    expect((await staffSees(ann.id)).early_bird).toBe(false);
  });

  it("counts the slip that was accepted, not one that was rejected", async () => {
    const ann = await signUp("Ann");
    const claim = await pay(ann.id, "Ann", "08:30");
    await rejectClaim(claim.claim_id, "Not a slip", STAFF);
    at("2027-01-11T09:00:00+07:00");
    await submitSlip(ann.id, JPEG);
    await approveClaim(claim.claim_id, STAFF);
    expect((await staffSees(ann.id)).early_bird).toBe(false);
  });

  it("is kept when they only replace a slip that is still waiting", async () => {
    const ann = await signUp("Ann");
    const claim = await pay(ann.id, "Ann", "08:30");
    at("2027-01-11T09:00:00+07:00");
    await submitSlip(ann.id, JPEG);
    await approveClaim(claim.claim_id, STAFF);
    expect((await staffSees(ann.id)).early_bird).toBe(true);
  });

  it("is off without a cut-off", () => {
    const paid = makeClaim({ status: "confirmed", deposit_at: "2027-01-05T10:00:00+07:00" });
    expect(earlyBirdOf(parseSettings([]), paid, Date.now()).state).toBe("none");
  });

  it("tells people the offer and the last moment to pay", async () => {
    await signUp("Ann");
    expect((await theySee("Ann")).early_bird).toEqual({ state: "open", until: "10 Jan, 11:59 PM", offer: "1 free printed photo" });
  });
});

describe("check-in", () => {
  it("is refused to someone who registered online and has not paid", async () => {
    const ann = await signUp("Ann");
    for (const action of ["arrive", "start", "done"] as const) expect(await codeOf(progress(ann.id, action, STAFF))).toBe("no_deposit");
    const claim = await pay(ann.id, "Ann", "08:30");
    expect(await codeOf(progress(ann.id, "arrive", STAFF))).toBe("no_deposit"); // the slip is not approved yet
    expect((await fresh()).queue).toEqual([]); // and no queue number was used up
    expect((await staffSees(ann.id)).needs_deposit).toBe(true);

    await approveClaim(claim.claim_id, STAFF);
    expect((await staffSees(ann.id)).needs_deposit).toBe(false);
    expect(await codeOf(progress(ann.id, "arrive", STAFF))).toBe("no error");
  });

  it("is open to a walk-in without a slot, who pays at the desk", async () => {
    const walk = await addWalkIn({ ...details("Wan"), email: "" }, STAFF);
    expect((await staffSees(walk.id)).needs_deposit).toBe(false);
    expect(await codeOf(progress(walk.id, "arrive", STAFF))).toBe("no error");
  });

  it("is refused to a walk-in who only holds a slot, until the deposit is marked as paid", async () => {
    const walk = await addWalkIn({ ...details("Wan"), email: "" }, STAFF);
    await staffReserve(walk.id, DAY, "08:30", STAFF, false);
    expect(await codeOf(progress(walk.id, "arrive", STAFF))).toBe("no_deposit");
    await staffReserve(walk.id, DAY, "08:30", STAFF, true);
    expect(await codeOf(progress(walk.id, "arrive", STAFF))).toBe("no error");
  });

  it("still lets staff mark a no-show", async () => {
    const ann = await signUp("Ann");
    await bookSlot(ann.id, DAY, "08:30", mail("Ann"));
    expect(await codeOf(progress(ann.id, "no_show", STAFF))).toBe("no error");
  });

  it("does not stop someone who is already at the booth", async () => {
    const ann = await signUp("Ann");
    const claim = await approveClaim((await pay(ann.id, "Ann", "08:30")).claim_id, STAFF);
    await progress(ann.id, "arrive", STAFF);
    await cancelClaim(claim.claim.claim_id, STAFF);
    expect((await staffSees(ann.id)).needs_deposit).toBe(false);
    expect(await codeOf(progress(ann.id, "start", STAFF))).toBe("no error");
  });
});

describe("the email texts in the sheet", () => {
  it("move on to the text with the reference number while nobody has changed them", () => {
    const before = {
      email_confirm_body:
        "Dear {name},\n\nWe have received your deposit. Your slot is confirmed:\n\n{day} at {time}\n{product}\n\nPlease show your pass at the booth:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you there,\nTASA Snap Studio Team",
      email_reminder_body:
        "Dear {name},\n\nYour photo slot ({product}) is coming up: {day} at {time}, in about {minutes} minutes.\n\nPlease come to the booth a few minutes early and show your pass:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you soon,\nTASA Snap Studio Team",
    };
    for (const [key, old] of Object.entries(before)) {
      const next = upgradedDefault(key, old);
      expect(next).toContain("{ref}");
      expect(next).toBe(SETTING_DEFS.find((d) => d.key === key)!.value);
    }
  });
});
