// The email that tells a customer their slip was approved or rejected: whether it went out is
// written on the booking row, shown to staff, and can be sent again.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { liveClaimOf } from "@/lib/booking";
import { noticeKind } from "@/lib/email";
import { TABS } from "@/lib/schema";
import { parseSettings } from "@/lib/settings";
import {
  ServiceError,
  approveClaim,
  bookSlot,
  cancelClaim,
  noticeFor,
  recordEmailOutcome,
  register,
  rejectClaim,
  submitSlip,
} from "@/lib/service";
import { loadSnapshot, setSheetsApi, type Snapshot } from "@/lib/store";
import type { Claim, Customer } from "@/lib/types";
import { claimDecisionInput } from "@/lib/validate";
import { myView, staffView } from "@/lib/view";
import { makeClaim, makeCustomer } from "./factories";
import { FakeSheets } from "./fakeSheets";

// The Gmail connection is replaced, so the route below can be run with an email that works or fails.
const transport = vi.hoisted(() => ({ sendMail: vi.fn(), verify: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => transport } }));
// Signing in is not what is tested here: every request comes from a staff member.
vi.mock("@/lib/session", () => ({
  apiStaff: async () => ({ email: "staff@example.com", name: "Staff" }),
  baseUrl: () => "https://booth.example",
}));

// The staff card is drawn without the live data behind it: only its own words are looked at.
vi.mock("@/components/staff/StaffData", () => ({
  useStaff: () => ({ data: null, error: "", now: Date.parse("2027-01-10T10:00:00+07:00"), loadedAt: 0, refresh: async () => {}, putCustomer: () => {} }),
}));

import { POST } from "@/app/api/staff/claims/[id]/route";
import { CustomerCard } from "@/components/staff/CustomerCard";
import { mailLine, type MailResult } from "@/components/staff/SlipDecision";
import { JustDecided, type Decided } from "@/components/staff/Slips";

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

/** A customer who has booked a slot and uploaded a slip: what staff then approve or reject. */
async function submitted(name: string, time = "08:30") {
  const customer = await register(`${name.toLowerCase()}@example.com`, details(name));
  await bookSlot(customer.id, DAY, time, customer.email);
  await submitSlip(customer.id, jpeg());
  const snap = await loadSnapshot({ fresh: true });
  return { customer, claim: liveClaimOf(snap.claims, customer.id, Date.now())! };
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ServiceError) return `${e.code} ${e.status}`;
    return `other: ${String(e)}`;
  }
  return "no error";
}

const minutes = (n: number) => vi.setSystemTime(new Date(Date.now() + n * 60_000));
const rowOf = (claimId: string) => sheet.findRow(TABS.bookings, "claim_id", claimId);
const cell = (claimId: string, header: string) => sheet.cell(TABS.bookings, rowOf(claimId), header);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  sheet = new FakeSheets();
  for (const time of ["08:30", "08:45", "09:00"]) sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  setSheetsApi(sheet);
  transport.sendMail.mockReset();
  transport.sendMail.mockResolvedValue({});
  vi.stubEnv("EMAIL_DRY_RUN", "");
  vi.stubEnv("GMAIL_USER", "booth@example.com");
  vi.stubEnv("GMAIL_APP_PASSWORD", "not-a-real-password");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("recordEmailOutcome", () => {
  it("writes the outcome and the time on that booking's row, and touches no other booking", async () => {
    const mya = await submitted("Mya", "08:30");
    const htet = await submitted("Htet", "08:45");
    const htetBefore = [...sheet.tabs.get(TABS.bookings)![rowOf(htet.claim.claim_id) - 1]];

    minutes(3);
    const claim = await recordEmailOutcome(mya.claim.claim_id, "failed");

    expect(claim).toMatchObject({ claim_id: mya.claim.claim_id, email_status: "failed", email_at: "2027-01-10T10:03:00+07:00" });
    expect(cell(mya.claim.claim_id, "email_status")).toBe("failed");
    expect(cell(mya.claim.claim_id, "email_at")).toBe("2027-01-10T10:03:00+07:00");
    expect(cell(mya.claim.claim_id, "status")).toBe("submitted"); // the decision itself is left alone
    expect(sheet.tabs.get(TABS.bookings)![rowOf(htet.claim.claim_id) - 1]).toEqual(htetBefore);

    const snap = await loadSnapshot({ fresh: true });
    expect(snap.claims.find((c) => c.claim_id === mya.claim.claim_id)).toMatchObject({ email_status: "failed", email_at: "2027-01-10T10:03:00+07:00" });
    expect(snap.claims.find((c) => c.claim_id === htet.claim.claim_id)).toMatchObject({ email_status: "", email_at: "" });
  });

  it("still lands on the right booking after someone has sorted the sheet", async () => {
    const mya = await submitted("Mya", "08:30");
    const htet = await submitted("Htet", "08:45");
    expect([rowOf(mya.claim.claim_id), rowOf(htet.claim.claim_id)]).toEqual([2, 3]);
    await loadSnapshot(); // a copy from before the rows moved must not be used to find the row
    sheet.reverseRows(TABS.bookings);
    expect([rowOf(mya.claim.claim_id), rowOf(htet.claim.claim_id)]).toEqual([3, 2]);

    await recordEmailOutcome(mya.claim.claim_id, "failed");

    expect(cell(mya.claim.claim_id, "email_status")).toBe("failed");
    expect(cell(mya.claim.claim_id, "email_at")).toBe("2027-01-10T10:00:00+07:00");
    expect(cell(htet.claim.claim_id, "email_status")).toBe("");
    expect(cell(htet.claim.claim_id, "email_at")).toBe("");
  });

  it("replaces a failure with the later result when the email is sent again", async () => {
    const { claim } = await submitted("Mya");
    await recordEmailOutcome(claim.claim_id, "failed");
    minutes(5);
    await recordEmailOutcome(claim.claim_id, "sent");
    expect(cell(claim.claim_id, "email_status")).toBe("sent");
    expect(cell(claim.claim_id, "email_at")).toBe("2027-01-10T10:05:00+07:00");
  });

  it("refuses a booking that is not in the sheet", async () => {
    await expect(recordEmailOutcome("B-nope", "failed")).rejects.toThrow(/not found/i);
  });
});

describe("approveClaim and rejectClaim", () => {
  it("approveClaim hands back the settings it read, so the email needs no second read of the sheet", async () => {
    sheet.addRow(TABS.settings, ["email_confirm_subject", "You are in: {day}", ""]);
    const { claim } = await submitted("Mya");
    const reads = sheet.reads;
    const result = await approveClaim(claim.claim_id, STAFF);
    expect(result.settings.email_confirm_subject).toBe("You are in: {day}");
    expect(result.settings.reject_hold_hours).toBe(24);
    expect(sheet.reads - reads).toBe(1);
  });

  it("rejectClaim hands back the settings it read", async () => {
    sheet.addRow(TABS.settings, ["email_reject_subject", "Slip again please", ""]);
    const { claim } = await submitted("Mya");
    const reads = sheet.reads;
    const result = await rejectClaim(claim.claim_id, "The slip cannot be read.", STAFF);
    expect(result.settings.email_reject_subject).toBe("Slip again please");
    expect(sheet.reads - reads).toBe(1);
  });

  it("approveClaim clears the outcome of the earlier rejection email", async () => {
    const { customer, claim } = await submitted("Mya");
    await rejectClaim(claim.claim_id, "The slip cannot be read.", STAFF);
    await submitSlip(customer.id, jpeg()); // the student uploads a new slip
    await recordEmailOutcome(claim.claim_id, "failed"); // the rejection email's result lands after it
    expect(cell(claim.claim_id, "email_status")).toBe("failed");

    const result = await approveClaim(claim.claim_id, STAFF);

    expect(result.claim).toMatchObject({ status: "confirmed", email_status: "", email_at: "" });
    expect(cell(claim.claim_id, "email_status")).toBe("");
    expect(cell(claim.claim_id, "email_at")).toBe("");
    expect(cell(claim.claim_id, "status")).toBe("confirmed");
  });

  it("rejectClaim clears the outcome of the earlier rejection email", async () => {
    const { customer, claim } = await submitted("Mya");
    await rejectClaim(claim.claim_id, "The slip cannot be read.", STAFF);
    await recordEmailOutcome(claim.claim_id, "sent");
    await submitSlip(customer.id, jpeg());

    const result = await rejectClaim(claim.claim_id, "The amount is not the deposit amount.", STAFF);

    expect(result.claim).toMatchObject({ status: "held", reject_reason: "The amount is not the deposit amount.", email_status: "", email_at: "" });
    expect(cell(claim.claim_id, "email_status")).toBe("");
    expect(cell(claim.claim_id, "email_at")).toBe("");
  });
});

describe("noticeKind", () => {
  it("is the confirmation email for a confirmed booking", () => {
    expect(noticeKind(makeClaim({ status: "confirmed", hold_until: "" }))).toBe("confirm");
  });

  it("is the rejection email for a held booking that carries a reject reason", () => {
    expect(noticeKind(makeClaim({ status: "held", reject_reason: "The slip cannot be read." }))).toBe("reject");
  });

  it.each<[string, Partial<Claim>]>([
    ["a held booking that was never rejected", { status: "held", reject_reason: "" }],
    ["a held booking whose reason is only spaces", { status: "held", reject_reason: "   " }],
    ["a booking with a slip waiting", { status: "submitted", reject_reason: "" }],
    ["a cancelled booking", { status: "cancelled", reject_reason: "The slip cannot be read." }],
    ["a booking that lost its slot", { status: "lost" }],
    ["a booking that was released", { status: "released" }],
  ])("is no email at all for %s", (_label, over) => {
    expect(noticeKind(makeClaim(over))).toBeNull();
  });
});

describe("claimDecisionInput", () => {
  it("accepts the request to send the email again", () => {
    expect(claimDecisionInput.parse({ action: "notify" })).toEqual({ action: "notify" });
  });

  it("still refuses an action it does not know", () => {
    expect(claimDecisionInput.safeParse({ action: "resend" }).success).toBe(false);
  });
});

describe("what the pages are given", () => {
  const NOW = T0.getTime();
  const ann = makeCustomer({ id: "c-ann", email: "ann@example.com", name: "Ann" });

  function snapshot(customers: Customer[], claims: Claim[]): Snapshot {
    return { fetchedAt: NOW, settings: parseSettings([]), slots: [{ date: DAY, time: "08:30", open: true, product: "studio" as const }], staff: new Set([STAFF]), customers, claims, customerCols: new Map(), claimCols: new Map(), slipCounts: new Map(), choices: [], queue: [], queueEnd: 1, stations: [] };
  }
  const rejected = (over: Partial<Claim> = {}) =>
    makeClaim({ customer_id: "c-ann", date: DAY, status: "held", hold_until: "2027-01-11T09:58:00+07:00", reject_reason: "The slip cannot be read.", ...over });

  it("gives staff the email outcome of the customer's booking, and when it happened", () => {
    const view = staffView(snapshot([ann], [rejected({ email_status: "failed", email_at: "2027-01-10T09:58:00+07:00" })]), NOW);
    expect(view.customers[0].booking).toMatchObject({ status: "held", email_status: "failed", email_at: "2027-01-10T09:58:00+07:00" });
  });

  it("gives an empty outcome when nothing is recorded", () => {
    const view = staffView(snapshot([ann], [rejected()]), NOW);
    expect(view.customers[0].booking).toMatchObject({ email_status: "", email_at: "" });
  });

  it("reads a value it does not know as no outcome, and forgives capitals and spaces", () => {
    const odd = staffView(snapshot([ann], [rejected({ email_status: "yes" as Claim["email_status"], email_at: "2027-01-10T09:58:00+07:00" })]), NOW);
    expect(odd.customers[0].booking?.email_status).toBe("");
    const typed = staffView(snapshot([ann], [rejected({ email_status: " Failed " as Claim["email_status"] })]), NOW);
    expect(typed.customers[0].booking?.email_status).toBe("failed");
  });

  it("does not show the outcome of the rejection email once a new slip is waiting", () => {
    const again = rejected({ status: "submitted", hold_until: "", reject_reason: "", slip_id: "S-2", email_status: "failed", email_at: "2027-01-10T09:58:00+07:00" });
    const view = staffView(snapshot([ann], [again]), NOW);
    expect(view.customers[0].booking).toMatchObject({ status: "submitted", email_status: "", email_at: "" });
  });

  it("gives the student's own page the same booking shape", () => {
    const view = myView(snapshot([ann], [rejected({ email_status: "sent", email_at: "2027-01-10T09:58:00+07:00" })]), "ann@example.com", NOW);
    expect(view.booking).toMatchObject({ email_status: "sent", email_at: "2027-01-10T09:58:00+07:00" });
  });

  it("shows staff what was written in the sheet, read back through the store", async () => {
    const { customer, claim } = await submitted("Mya");
    await rejectClaim(claim.claim_id, "The slip cannot be read.", STAFF);
    minutes(1);
    await recordEmailOutcome(claim.claim_id, "failed");

    const view = staffView(await loadSnapshot({ fresh: true }), Date.now());
    const mine = view.customers.find((c) => c.id === customer.id)!;
    expect(mine.status).toBe("slip_rejected");
    expect(mine.booking).toMatchObject({ claim_id: claim.claim_id, email_status: "failed", email_at: "2027-01-10T10:01:00+07:00" });
  });
});

describe("noticeFor", () => {
  it("finds the confirmation email for a confirmed booking, with the customer and the settings", async () => {
    const { customer, claim } = await submitted("Mya");
    await approveClaim(claim.claim_id, STAFF);
    const notice = await noticeFor(claim.claim_id);
    expect(notice.kind).toBe("confirm");
    expect(notice.claim).toMatchObject({ claim_id: claim.claim_id, status: "confirmed" });
    expect(notice.customer.id).toBe(customer.id);
    expect(notice.settings.late_minutes).toBe(10);
  });

  it("finds the rejection email, with the reason that was stored, for a rejected booking", async () => {
    const { claim } = await submitted("Mya");
    await rejectClaim(claim.claim_id, "The slip cannot be read.", STAFF);
    const notice = await noticeFor(claim.claim_id);
    expect(notice.kind).toBe("reject");
    expect(notice.claim.reject_reason).toBe("The slip cannot be read.");
  });

  it("refuses, in plain words, when the booking has no email to send", async () => {
    const waiting = await submitted("Mya", "08:30");
    expect(await codeOf(noticeFor(waiting.claim.claim_id))).toBe("no_email 409");
    await expect(noticeFor(waiting.claim.claim_id)).rejects.toThrow("There is no email to send for this booking.");

    await cancelClaim(waiting.claim.claim_id, STAFF);
    expect(await codeOf(noticeFor(waiting.claim.claim_id))).toBe("no_email 409");
    expect(await codeOf(noticeFor("B-nope"))).toBe("not_found 404");
  });

  it("refuses once the hold of a rejected booking has run out, because that email would promise a held slot", async () => {
    const { claim } = await submitted("Mya");
    await rejectClaim(claim.claim_id, "The slip cannot be read.", STAFF);
    minutes(24 * 60 - 1);
    expect((await noticeFor(claim.claim_id)).kind).toBe("reject");
    minutes(2);
    expect(await codeOf(noticeFor(claim.claim_id))).toBe("no_email 409");
  });
});

describe("POST /api/staff/claims/[id]", () => {
  const call = async (id: string, body: unknown) => {
    const res = await POST(new Request(`https://booth.example/api/staff/claims/${id}`, { method: "POST", body: JSON.stringify(body) }), {
      params: Promise.resolve({ id }),
    });
    return { status: res.status, json: (await res.json()) as { ok?: boolean; error?: string; code?: string; email?: { sent: boolean; dry_run: boolean; to: string; error: string } | null } };
  };
  const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

  it("approving with an email that goes out records 'sent', with one read for the decision and one for the note", async () => {
    const { claim } = await submitted("Mya");
    const reads = sheet.reads;
    minutes(2);
    const { status, json } = await call(claim.claim_id, { action: "approve" });

    expect(status).toBe(200);
    expect(json).toEqual({ ok: true, email: { sent: true, dry_run: false, to: "mya@personal.example, mya@example.com", error: "" } });
    expect(cell(claim.claim_id, "status")).toBe("confirmed");
    expect(cell(claim.claim_id, "email_status")).toBe("sent");
    expect(cell(claim.claim_id, "email_at")).toBe("2027-01-10T10:02:00+07:00");
    expect(sheet.reads - reads).toBe(2);
  });

  it("approving with an email that fails keeps the decision, says so, and records 'failed'", async () => {
    const errors = quiet();
    transport.sendMail.mockRejectedValueOnce(new Error("Invalid login"));
    const { claim } = await submitted("Mya");
    const { status, json } = await call(claim.claim_id, { action: "approve" });

    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.email).toMatchObject({ sent: false, dry_run: false, error: "The email could not be sent. Please tell the customer yourself." });
    expect(cell(claim.claim_id, "status")).toBe("confirmed");
    expect(cell(claim.claim_id, "email_status")).toBe("failed");
    expect(cell(claim.claim_id, "email_at")).toBe("2027-01-10T10:00:00+07:00");
    expect(errors).toHaveBeenCalled();
  });

  it("rejecting with an email that fails records 'failed' next to the reason", async () => {
    quiet();
    transport.sendMail.mockRejectedValueOnce(new Error("Too many login attempts"));
    const { claim } = await submitted("Mya");
    const { json } = await call(claim.claim_id, { action: "reject", reason: "The slip cannot be read." });

    expect(json.email).toMatchObject({ sent: false, dry_run: false });
    expect(cell(claim.claim_id, "status")).toBe("held");
    expect(cell(claim.claim_id, "reject_reason")).toBe("The slip cannot be read.");
    expect(cell(claim.claim_id, "email_status")).toBe("failed");
  });

  it("records 'test' when the site only logs emails", async () => {
    vi.stubEnv("EMAIL_DRY_RUN", "1");
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { claim } = await submitted("Mya");
    const { json } = await call(claim.claim_id, { action: "reject", reason: "The slip cannot be read." });

    expect(json.email).toMatchObject({ sent: false, dry_run: true });
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(cell(claim.claim_id, "email_status")).toBe("test");
  });

  it("still answers normally when the note itself cannot be written", async () => {
    const errors = quiet();
    const { claim } = await submitted("Mya");
    // The sheet stops taking writes after the decision is saved, while the email is going out.
    transport.sendMail.mockImplementationOnce(async () => {
      sheet.updateCells = async () => {
        throw new Error("Quota exceeded");
      };
      throw new Error("Invalid login");
    });
    const { status, json } = await call(claim.claim_id, { action: "approve" });

    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.email).toMatchObject({ sent: false, dry_run: false, error: "The email could not be sent. Please tell the customer yourself." });
    expect(cell(claim.claim_id, "status")).toBe("confirmed");
    expect(cell(claim.claim_id, "email_status")).toBe("");
    expect(errors).toHaveBeenCalledTimes(2); // the email, then the note
  });

  it("'notify' sends the confirmation again for a confirmed booking and replaces 'failed' with 'sent'", async () => {
    quiet();
    transport.sendMail.mockRejectedValueOnce(new Error("Invalid login"));
    const { claim } = await submitted("Mya");
    await call(claim.claim_id, { action: "approve" });
    expect(cell(claim.claim_id, "email_status")).toBe("failed");

    minutes(30);
    const { status, json } = await call(claim.claim_id, { action: "notify" });

    expect(status).toBe(200);
    expect(json).toEqual({ ok: true, email: { sent: true, dry_run: false, to: "mya@personal.example, mya@example.com", error: "" } });
    const mail = transport.sendMail.mock.calls.at(-1)![0] as { to: string[]; subject: string; text: string };
    expect(mail.subject).toContain("is confirmed");
    expect(mail.to).toEqual(["mya@personal.example", "mya@example.com"]);
    expect(cell(claim.claim_id, "email_status")).toBe("sent");
    expect(cell(claim.claim_id, "email_at")).toBe("2027-01-10T10:30:00+07:00");
    expect(cell(claim.claim_id, "status")).toBe("confirmed");
  });

  it("'notify' sends the rejection again with the reason that was stored", async () => {
    quiet();
    transport.sendMail.mockRejectedValueOnce(new Error("Invalid login"));
    const { claim } = await submitted("Mya");
    await call(claim.claim_id, { action: "reject", reason: "The amount is not the deposit amount." });
    const holdUntil = cell(claim.claim_id, "hold_until");

    minutes(30);
    const { json } = await call(claim.claim_id, { action: "notify" });

    expect(json.email).toMatchObject({ sent: true });
    const mail = transport.sendMail.mock.calls.at(-1)![0] as { subject: string; text: string };
    expect(mail.subject).toContain("upload your");
    expect(mail.text).toContain("Reason: The amount is not the deposit amount.");
    expect(cell(claim.claim_id, "email_status")).toBe("sent");
    expect(cell(claim.claim_id, "status")).toBe("held");
    expect(cell(claim.claim_id, "hold_until")).toBe(holdUntil); // sending again does not move the hold
  });

  it("'notify' that fails again records the new failure", async () => {
    quiet();
    transport.sendMail.mockRejectedValue(new Error("Invalid login"));
    const { claim } = await submitted("Mya");
    await call(claim.claim_id, { action: "approve" });
    minutes(30);
    const { status, json } = await call(claim.claim_id, { action: "notify" });

    expect(status).toBe(200);
    expect(json.email).toMatchObject({ sent: false, dry_run: false });
    expect(cell(claim.claim_id, "email_status")).toBe("failed");
    expect(cell(claim.claim_id, "email_at")).toBe("2027-01-10T10:30:00+07:00");
  });

  it("'notify' answers 409 and sends nothing when the booking has no email to send", async () => {
    const { claim } = await submitted("Mya");
    const writes = sheet.writes;
    const { status, json } = await call(claim.claim_id, { action: "notify" });

    expect(status).toBe(409);
    expect(json.error).toBe("There is no email to send for this booking.");
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(sheet.writes).toBe(writes);
  });

  it("cancelling still sends no email and records none", async () => {
    const { claim } = await submitted("Mya");
    const { json } = await call(claim.claim_id, { action: "cancel" });
    expect(json).toEqual({ ok: true, email: null });
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(cell(claim.claim_id, "email_status")).toBe("");
  });
});

describe("mailLine: what staff read about the email", () => {
  it("is an error, in the server's words, when the email could not be sent", () => {
    const line = mailLine({ sent: false, dry_run: false, to: "mya@example.com", error: "The email could not be sent. Please tell the customer yourself." });
    expect(line).toEqual({ tone: "error", text: "The email could not be sent. Please tell the customer yourself." });
  });

  it("is still an error when the server gave no words for the failure", () => {
    expect(mailLine({ sent: false, dry_run: false, to: "", error: "" })).toMatchObject({ tone: "error", text: expect.stringContaining("could not be sent") });
  });

  it("is a warning, not an error, when the site is in email test mode", () => {
    const line = mailLine({ sent: false, dry_run: true, to: "mya@example.com", error: "" });
    expect(line.tone).toBe("warn");
    expect(line.text).toBe("Email not sent: the site is in email test mode. It would have gone to mya@example.com.");
  });

  it("is good news, with the addresses, when the email went out", () => {
    expect(mailLine({ sent: true, dry_run: false, to: "mya@personal.example, mya@example.com", error: "" })).toEqual({
      tone: "ok",
      text: "Email sent to mya@personal.example, mya@example.com.",
    });
  });

  it("says nothing when the action sends no email", () => {
    expect(mailLine(null)).toEqual({ tone: "ok", text: "" });
  });
});

// Drawn to plain HTML on the server: this shows what the card says, not how it looks or what a
// click does.
describe("the customer card", () => {
  const NOW = T0.getTime();
  const AT = "2027-01-10T09:58:00+07:00";
  const rejectedHold = { status: "held", hold_until: "2027-01-11T09:58:00+07:00", reject_reason: "The slip cannot be read." } as const;
  const confirmedSlot = { status: "confirmed", hold_until: "" } as const;

  function card(claim: Partial<Claim>, expanded = true) {
    const ann = makeCustomer({ id: "c-ann", email: "ann@example.com", name: "Ann", whatsapp: "+66812345678" });
    const snap: Snapshot = {
      fetchedAt: NOW,
      settings: parseSettings([]),
      slots: [{ date: DAY, time: "08:30", open: true, product: "studio" as const }],
      staff: new Set([STAFF]),
      customers: [ann],
      claims: [makeClaim({ customer_id: "c-ann", date: DAY, ...claim })],
      customerCols: new Map(),
      claimCols: new Map(),
      slipCounts: new Map(),
      choices: [],
      queue: [],
      queueEnd: 1, stations: [],
    };
    const view = staffView(snap, NOW);
    const html = renderToStaticMarkup(
      createElement("ul", null, createElement(CustomerCard, { customer: view.customers[0], settings: view.settings, expanded, onToggle: () => {} })),
    );
    const words = (part: string) => part.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    return { text: words(html), alerts: (html.match(/<div role="alert"[\s\S]*?<\/div>/g) ?? []).map(words) };
  }

  it("keeps a red notice, with the time, the WhatsApp number and a way to send again, when the rejection email failed", () => {
    const { alerts } = card({ ...rejectedHold, email_status: "failed", email_at: AT });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain("The email about the rejected slip could not be sent (10 Jan, 9:58 AM).");
    expect(alerts[0]).toContain("the slot is only held until 11 Jan, 9:58 AM");
    expect(alerts[0]).toContain("Please tell them yourself — WhatsApp +66812345678.");
    expect(alerts[0]).toContain("Send the email again");
  });

  it("keeps the same notice when the confirmation email failed", () => {
    const { alerts } = card({ ...confirmedSlot, email_status: "failed", email_at: AT });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain("The confirmation email could not be sent (10 Jan, 9:58 AM).");
    expect(alerts[0]).toContain("Send the email again");
  });

  it("flags the failure on the closed card too, so it is seen in the list", () => {
    expect(card({ ...rejectedHold, email_status: "failed", email_at: AT }, false).text).toContain("Email not sent");
    expect(card({ ...confirmedSlot, email_status: "sent", email_at: AT }, false).text).not.toContain("Email not sent");
  });

  it("says quietly when the email was sent", () => {
    const { text, alerts } = card({ ...confirmedSlot, email_status: "sent", email_at: AT });
    expect(text).toContain("The confirmation email was sent on 10 Jan, 9:58 AM.");
    expect(text).not.toContain("Send the email again");
    expect(alerts).toHaveLength(0);
  });

  it("says quietly that the site is in email test mode", () => {
    const { text, alerts } = card({ ...confirmedSlot, email_status: "test", email_at: AT });
    expect(text).toContain("Email not sent: the site is in email test mode.");
    expect(text).not.toContain("Send the email again");
    expect(alerts).toHaveLength(0);
  });

  it("says nothing about email when none was tried, or when the failure belongs to an earlier slip", () => {
    for (const claim of [confirmedSlot, { status: "submitted", hold_until: "", slip_id: "S-2", email_status: "failed", email_at: AT } as const]) {
      const { text, alerts } = card(claim);
      expect(text).not.toMatch(/email (was sent|could not be sent)|Email not sent/);
      expect(alerts).toHaveLength(0);
    }
  });
});

describe("the 'Just decided' list on the slips page", () => {
  const failed: MailResult = { sent: false, dry_run: false, to: "mya@personal.example, mya@example.com", error: "The email could not be sent. Please tell the customer yourself." };
  const sent: MailResult = { sent: true, dry_run: false, to: "htet@personal.example, htet@example.com", error: "" };
  const testMode: MailResult = { sent: false, dry_run: true, to: "nan@example.com", error: "" };
  const entry = (key: number, name: string, action: "approve" | "reject", email: MailResult, whatsapp = "+66812345678"): Decided => ({
    key,
    customerId: `C-${key}`,
    name,
    day: "Wed 20 Jan",
    slot: "8:30 AM",
    whatsapp,
    outcome: { claimId: `B-${key}`, action, email },
  });

  function list(entries: Decided[]) {
    const html = renderToStaticMarkup(createElement(JustDecided, { entries, onDismiss: () => {}, onDismissRest: () => {} }));
    const words = (part: string) => part.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    // Each entry is one notice: an "alert" is the red one, a "status" is any other.
    const notices = [...html.matchAll(/<div role="(alert|status)"[\s\S]*?<\/a><\/div>/g)].map((m) => ({ role: m[1], text: words(m[0]) }));
    return { html, text: words(html), notices };
  }

  it("shows nothing until a decision has been made", () => {
    expect(list([]).html).toBe("");
  });

  it("shows a rejection whose email failed as an error, with the name, the slot and the WhatsApp number", () => {
    const { notices } = list([entry(1, "Mya", "reject", failed)]);
    expect(notices).toHaveLength(1);
    expect(notices[0].role).toBe("alert");
    expect(notices[0].text).toContain("Mya · Wed 20 Jan · 8:30 AM");
    expect(notices[0].text).toContain("Rejected. The slot stays held so they can upload again. The email could not be sent. Please tell the customer yourself.");
    expect(notices[0].text).toContain("Their WhatsApp number: +66812345678.");
    expect(notices[0].text).toContain("Dismiss");
  });

  it("says so when the customer gave no WhatsApp number", () => {
    expect(list([entry(1, "Mya", "approve", failed, "")]).notices[0].text).toContain("They gave no WhatsApp number.");
  });

  it("shows a decision whose email went out, or was held back by test mode, without the alarm", () => {
    const { notices } = list([entry(2, "Htet", "approve", sent), entry(1, "Nan", "approve", testMode)]);
    expect(notices.map((n) => n.role)).toEqual(["status", "status"]);
    expect(notices[0].text).toContain("Htet · Wed 20 Jan · 8:30 AM");
    expect(notices[0].text).toContain("Confirmed. Email sent to htet@personal.example, htet@example.com.");
    expect(notices[0].text).not.toContain("WhatsApp");
    expect(notices[1].text).toContain("Confirmed. Email not sent: the site is in email test mode.");
  });

  it("offers to dismiss the others in one go, but never the failed emails", () => {
    expect(list([entry(3, "Htet", "approve", sent), entry(2, "Nan", "approve", sent), entry(1, "Mya", "reject", failed)]).text).toContain("Dismiss all but failed emails");
    expect(list([entry(2, "Htet", "approve", sent), entry(1, "Nan", "approve", sent)]).text).toContain("Dismiss all");
    expect(list([entry(2, "Mya", "reject", failed), entry(1, "Htet", "approve", sent)]).text).not.toContain("Dismiss all");
  });
});
