// Everything the app can do to the data. Route handlers call these; nothing else writes.

import { randomBytes } from "node:crypto";
import { isLive, liveClaimOf, noticeKind, winnerFor } from "./booking";
import { computeBalance } from "./pricing";
import { parseSlipUpload } from "./slips";
import {
  insertClaim,
  insertCustomer,
  insertSlip,
  loadSnapshot,
  patchClaim,
  patchCustomer,
  recentSnapshot,
  type Snapshot,
} from "./store";
import { addMinutesIso, nowIso, slotStartMs } from "./time";
import type { Claim, ClaimStatus, Customer, Order } from "./types";

export class ServiceError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number = 400,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export type Details = {
  name: string;
  student_id: string;
  program: string;
  photo_email: string;
  whatsapp: string;
  minimal_frames: number;
  luxury_frames: number;
  extra_prints: number;
  notes: string;
};

export type BookResult =
  | { ok: true; claim: Claim }
  | { ok: false; reason: "taken" | "closed" | "locked" | "superseded" };

/** One account cannot fill the sheet: after these, the student is sent to TASA staff. */
export const MAX_SLIPS_PER_CUSTOMER = 10;
export const MAX_BOOKINGS_PER_CUSTOMER = 40;

const tooMany = (what: string) =>
  new ServiceError("too_many", `You have ${what} too many times. Please contact TASA staff.`, 429);

const newId = (prefix: string) => `${prefix}-${randomBytes(5).toString("hex")}`;
const newPassCode = () => randomBytes(18).toString("base64url");

function blankCustomer(): Omit<Customer, "row"> {
  return {
    id: "", created_at: "", email: "", name: "", student_id: "", program: "", photo_email: "", whatsapp: "",
    minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "", consent_at: "", source: "", pass_code: "",
    arrived_at: "", started_at: "", done_at: "", no_show_at: "", cancelled_at: "", order_saved_at: "",
    o_all_prints: 0, o_free_prints: 0, o_luxury_frames: 0, o_minimal_frames: 0, o_extra_time: 0,
    o_external_print: 0, o_note: "", balance_due: 0, balance_paid: 0, paid_at: "", photo_email_sent_at: "",
    photo_email_sent_by: "", updated_at: "",
  };
}

function findCustomer(snap: Snapshot, id: string): Customer {
  const customer = snap.customers.find((c) => c.id === id);
  if (!customer) throw new ServiceError("not_found", "That customer is not in the sheet.", 404);
  return customer;
}

function findClaim(snap: Snapshot, claimId: string): Claim {
  const claim = snap.claims.find((c) => c.claim_id === claimId);
  if (!claim) throw new ServiceError("not_found", "That booking is not in the sheet.", 404);
  return claim;
}

// ── registration ────────────────────────────────────────────────────────────

/** Creates the record for a Google account, or updates it if the account has one already. */
export async function register(signInEmail: string, details: Details): Promise<Customer> {
  const email = signInEmail.trim().toLowerCase();
  if (!email) throw new ServiceError("no_email", "Sign in first.", 401);
  const closed = (s: Snapshot) => !s.settings.registration_open && !s.customers.some((c) => c.email === email);
  // Refused from the remembered copy when there is one: a request that will be refused
  // anyway must not cost a read of the sheet (Google allows about 60 a minute for everyone).
  const seen = recentSnapshot();
  if (seen && closed(seen)) throw new ServiceError("closed", "Registration is closed.", 403);

  const snap = await loadSnapshot({ fresh: true });
  const existing = snap.customers.find((c) => c.email === email);
  if (existing) return patchCustomer(existing.id, details, snap);
  if (closed(snap)) throw new ServiceError("closed", "Registration is closed.", 403);
  const now = nowIso();
  await insertCustomer(
    { ...blankCustomer(), ...details, id: newId("C"), created_at: now, email, consent_at: now, source: "web", pass_code: newPassCode() },
    snap,
  );
  // If the same account submitted twice at once, the first row saved is the one that counts.
  // The store has already put the new row into its snapshot by that rule, so this is not a
  // read of the sheet (unless the snapshot had to be dropped).
  const after = await loadSnapshot();
  return after.customers.find((c) => c.email === email)!;
}

/** Staff add someone who did not register on the site. */
export async function addWalkIn(input: Details & { email: string }, actor: string): Promise<Customer> {
  const { email: rawEmail, ...details } = input;
  const email = rawEmail.trim().toLowerCase();
  const snap = await loadSnapshot({ fresh: true });
  if (email && snap.customers.some((c) => c.email === email)) {
    throw new ServiceError("exists", "Someone is already registered with that email.", 409);
  }
  const id = newId("C");
  await insertCustomer(
    {
      ...blankCustomer(),
      ...details,
      photo_email: details.photo_email || email,
      id,
      created_at: nowIso(),
      email,
      source: "walk-in",
      pass_code: newPassCode(),
      o_note: `Added by ${actor}`,
    },
    snap,
  );
  // The store has put the new row into its snapshot, so this is not another read of the sheet.
  const after = await loadSnapshot();
  return after.customers.find((c) => c.id === id) ?? findCustomer(await loadSnapshot({ fresh: true }), id);
}

export async function updateDetails(customerId: string, details: Partial<Details>): Promise<Customer> {
  return patchCustomer(customerId, details);
}

// ── booking ─────────────────────────────────────────────────────────────────

/**
 * Tries to take a slot for a customer.
 *
 * The rule that stops double booking: append a claim row, read the sheet again, and the
 * live claim highest in the sheet has the slot. Whoever is not highest marks their own
 * claim "lost". Appends are saved in arrival order, so exactly one person wins.
 */
export async function bookSlot(
  customerId: string,
  date: string,
  time: string,
  actor: string,
  opts: { staff?: boolean; confirm?: boolean } = {},
): Promise<BookResult> {
  const nowMs = Date.now();
  /** Whether this slot cannot be booked at all: not in the sheet, or (for a student) not open. */
  const closed = (s: Snapshot) => {
    const slot = s.slots.find((x) => x.date === date && x.time === time);
    if (!slot) return true;
    return !opts.staff && (!s.settings.registration_open || !slot.open || slotStartMs(date, time) <= nowMs);
  };
  // Refused from the remembered copy when there is one, so it costs no read of the sheet.
  const seen = opts.staff ? null : recentSnapshot();
  if (seen && closed(seen)) return { ok: false, reason: "closed" };

  const snap = await loadSnapshot({ fresh: true });
  const customer = findCustomer(snap, customerId);
  if (closed(snap)) return { ok: false, reason: "closed" };

  const existing = liveClaimOf(snap.claims, customerId, nowMs);
  if (existing && existing.date === date && existing.time === time) {
    if (opts.confirm && existing.status !== "confirmed") {
      const confirmed = await patchClaim(
        existing.claim_id,
        { status: "confirmed", decided_by: actor, decided_at: nowIso(), hold_until: "", reject_reason: "", email_status: "", email_at: "" },
        snap,
      );
      return { ok: true, claim: confirmed };
    }
    return { ok: true, claim: existing };
  }
  if (existing?.status === "confirmed" && !opts.staff) return { ok: false, reason: "locked" };

  const holder = winnerFor(snap.claims, date, time, nowMs);
  if (holder) return { ok: false, reason: "taken" };
  if (!opts.staff && snap.claims.filter((c) => c.customer_id === customerId).length >= MAX_BOOKINGS_PER_CUSTOMER) {
    throw tooMany("changed your slot");
  }

  // A change of slot keeps what the customer has already done: a submitted slip, or a confirmation.
  let status: ClaimStatus = "held";
  if (opts.confirm || existing?.status === "confirmed") status = "confirmed";
  else if (existing?.status === "submitted") status = "submitted";
  const holdMinutes = opts.staff ? snap.settings.reject_hold_hours * 60 : snap.settings.hold_minutes;
  const now = nowIso();
  const claimId = newId("B");
  await insertClaim(
    {
      claim_id: claimId,
      customer_id: customer.id,
      customer_name: customer.name,
      customer_email: customer.email,
      date,
      time,
      status,
      claimed_at: now,
      hold_until: status === "held" ? addMinutesIso(now, holdMinutes) : "",
      slip_id: existing?.slip_id ?? "",
      reject_reason: "",
      decided_by: opts.confirm ? actor : (existing?.decided_by ?? ""),
      decided_at: opts.confirm ? now : (existing?.decided_at ?? ""),
      created_by: actor,
      updated_at: now,
      email_status: "",
      email_at: "",
      reminder_status: "",
      reminder_at: "",
    },
    snap,
  );

  const after = await loadSnapshot({ fresh: true });
  const mine = findClaim(after, claimId);
  const winner = winnerFor(after.claims, date, time, Date.now());
  if (winner?.claim_id !== claimId) {
    await patchClaim(claimId, { status: "lost" }, after);
    return { ok: false, reason: "taken" };
  }

  // One live booking per customer: the most recent one stands.
  const others = after.claims.filter(
    (c) => c.customer_id === customerId && c.claim_id !== claimId && isLive(c, Date.now()),
  );
  if (others.some((c) => c.row > mine.row)) {
    await patchClaim(claimId, { status: "released" }, after);
    return { ok: false, reason: "superseded" };
  }
  for (const old of others) {
    await patchClaim(old.claim_id, { status: "released" }, after);
  }
  return { ok: true, claim: mine };
}

/** Staff place or move a booking, optionally as already paid. Closed slots are allowed. */
export function staffReserve(customerId: string, date: string, time: string, actor: string, confirm: boolean) {
  return bookSlot(customerId, date, time, actor, { staff: true, confirm });
}

/** A student gives their slot back before it is confirmed. */
export async function releaseSlot(customerId: string, actor: string): Promise<void> {
  const snap = await loadSnapshot({ fresh: true });
  const claim = liveClaimOf(snap.claims, customerId, Date.now());
  if (!claim) return;
  if (claim.status === "confirmed") {
    throw new ServiceError("locked", "Your slot is confirmed. Please contact TASA to change it.", 409);
  }
  await patchClaim(claim.claim_id, { status: "released", decided_by: actor, decided_at: nowIso() }, snap);
}

/** Stores a payment slip and marks the booking as waiting for staff. */
export async function submitSlip(customerId: string, upload: string): Promise<Claim> {
  const bytes = parseSlipUpload(upload); // throws before anything is read or written
  const noHold = () =>
    new ServiceError("no_hold", "Your hold on the slot has run out. Please pick a slot again.", 409);
  const locked = () => new ServiceError("locked", "Your booking is already confirmed.", 409);

  const snap = await loadSnapshot({ fresh: true });
  const customer = findCustomer(snap, customerId);
  const claim = liveClaimOf(snap.claims, customerId, Date.now());
  if (!claim) throw noHold();
  if (claim.status === "confirmed") throw locked();
  if ((snap.slipCounts.get(customerId) ?? 0) >= MAX_SLIPS_PER_CUSTOMER) throw tooMany("uploaded a slip");

  const slipId = newId("S");
  await insertSlip({ slip_id: slipId, customer_id: customer.id, claim_id: claim.claim_id, created_at: nowIso(), bytes });

  // The upload took a moment: make sure the hold did not run out meanwhile.
  const after = await loadSnapshot({ fresh: true });
  const still = liveClaimOf(after.claims, customerId, Date.now());
  if (!still || still.claim_id !== claim.claim_id) throw noHold();
  // Staff may have approved the booking while the slip was uploading: a paid booking stays paid.
  if (still.status === "confirmed") throw locked();
  return patchClaim(
    claim.claim_id,
    { status: "submitted", slip_id: slipId, reject_reason: "", hold_until: "", email_status: "", email_at: "" },
    after,
  );
}

// ── staff decisions ─────────────────────────────────────────────────────────

function requireStanding(snap: Snapshot, claim: Claim): void {
  const nowMs = Date.now();
  if (!isLive(claim, nowMs) || winnerFor(snap.claims, claim.date, claim.time, nowMs)?.claim_id !== claim.claim_id) {
    throw new ServiceError("not_live", "This booking no longer holds its slot.", 409);
  }
}

/** A booking with its customer and the settings read with it: what the email about it is built from. */
export type ClaimForEmail = { claim: Claim; customer: Customer; settings: Snapshot["settings"] };

export async function approveClaim(claimId: string, actor: string): Promise<ClaimForEmail> {
  const snap = await loadSnapshot({ fresh: true });
  const claim = findClaim(snap, claimId);
  requireStanding(snap, claim);
  const customer = findCustomer(snap, claim.customer_id);
  const updated = await patchClaim(
    claimId,
    // The email outcome is cleared with the decision, so an old one never shows against a new decision.
    { status: "confirmed", decided_by: actor, decided_at: nowIso(), reject_reason: "", hold_until: "", email_status: "", email_at: "" },
    snap,
  );
  return { claim: updated, customer, settings: snap.settings };
}

/** Rejects a slip but keeps the slot held, so the student can upload a new one. */
export async function rejectClaim(claimId: string, reason: string, actor: string): Promise<ClaimForEmail> {
  const snap = await loadSnapshot({ fresh: true });
  const claim = findClaim(snap, claimId);
  if (claim.status !== "submitted") {
    throw new ServiceError("not_submitted", "There is no slip waiting on this booking.", 409);
  }
  const customer = findCustomer(snap, claim.customer_id);
  const now = nowIso();
  const updated = await patchClaim(
    claimId,
    {
      status: "held",
      hold_until: addMinutesIso(now, snap.settings.reject_hold_hours * 60),
      reject_reason: reason.trim() || "The slip could not be accepted.",
      decided_by: actor,
      decided_at: now,
      email_status: "",
      email_at: "",
    },
    snap,
  );
  return { claim: updated, customer, settings: snap.settings };
}

export async function cancelClaim(claimId: string, actor: string): Promise<Claim> {
  const snap = await loadSnapshot({ fresh: true });
  findClaim(snap, claimId);
  return patchClaim(claimId, { status: "cancelled", decided_by: actor, decided_at: nowIso() }, snap);
}

/**
 * Notes on the booking's row how the email about a decision went, so a failure stays in front
 * of staff. The row is found with a fresh read (patchClaim reads the sheet again when it is
 * not handed a snapshot), and a new outcome replaces the one noted before.
 */
export async function recordEmailOutcome(claimId: string, outcome: "sent" | "failed" | "test"): Promise<Claim> {
  return patchClaim(claimId, { email_status: outcome, email_at: nowIso() });
}

/**
 * For "send the email again": the booking as the sheet has it now, and the email it calls for.
 * A hold that has run out gets none, because the rejection email promises a slot that is held.
 */
export async function noticeFor(claimId: string): Promise<ClaimForEmail & { kind: "confirm" | "reject" }> {
  const snap = await loadSnapshot({ fresh: true });
  const claim = findClaim(snap, claimId);
  const kind = isLive(claim, Date.now()) ? noticeKind(claim) : null;
  if (!kind) throw new ServiceError("no_email", "There is no email to send for this booking.", 409);
  return { kind, claim, customer: findCustomer(snap, claim.customer_id), settings: snap.settings };
}

// ── the day itself ──────────────────────────────────────────────────────────

export type ProgressAction = "arrive" | "start" | "done" | "no_show" | "undo";

export async function progress(customerId: string, action: ProgressAction, actor: string): Promise<Customer> {
  void actor;
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  const now = nowIso();
  let patch: Partial<Customer> = {};
  if (action === "arrive") {
    patch = { arrived_at: c.arrived_at || now, no_show_at: "" };
  } else if (action === "start") {
    patch = { arrived_at: c.arrived_at || now, started_at: c.started_at || now, no_show_at: "" };
  } else if (action === "done") {
    patch = { arrived_at: c.arrived_at || now, started_at: c.started_at || now, done_at: c.done_at || now, no_show_at: "" };
  } else if (action === "no_show") {
    patch = { no_show_at: now };
  } else {
    // step back once: undo whatever happened last
    if (c.no_show_at) patch = { no_show_at: "" };
    else if (c.done_at) patch = { done_at: "" };
    else if (c.started_at) patch = { started_at: "" };
    else if (c.arrived_at) patch = { arrived_at: "" };
  }
  return patchCustomer(customerId, patch, snap);
}

/** Records what the customer bought at the booth and what they paid. */
export async function saveOrder(
  customerId: string,
  order: Order & { note: string; balance_paid: number },
  actor: string,
): Promise<Customer> {
  void actor;
  const snap = await loadSnapshot({ fresh: true });
  const current = findCustomer(snap, customerId);
  const claim = liveClaimOf(snap.claims, customerId, Date.now());
  const balance = computeBalance(snap.settings, order, claim?.status === "confirmed");
  const now = nowIso();
  return patchCustomer(
    customerId,
    {
      order_saved_at: now,
      o_all_prints: order.all_prints,
      o_free_prints: order.free_prints,
      o_luxury_frames: order.luxury_frames,
      o_minimal_frames: order.minimal_frames,
      o_extra_time: order.extra_time,
      o_external_print: order.external_print,
      o_note: order.note,
      balance_due: balance.due,
      balance_paid: order.balance_paid,
      // The moment a payment was first saved. Saving the order again (a correction, one more
      // print) keeps it, so the day's takings do not move to the day of the correction.
      paid_at: order.balance_paid > 0 ? current.paid_at || now : "",
    },
    snap,
  );
}

/** Staff withdraw a customer entirely (or bring them back). Their slot is freed. */
export async function setCancelled(customerId: string, cancelled: boolean, actor: string): Promise<Customer> {
  const snap = await loadSnapshot({ fresh: true });
  findCustomer(snap, customerId);
  if (cancelled) {
    const claim = liveClaimOf(snap.claims, customerId, Date.now());
    if (claim) await patchClaim(claim.claim_id, { status: "cancelled", decided_by: actor, decided_at: nowIso() }, snap);
  }
  return patchCustomer(customerId, { cancelled_at: cancelled ? nowIso() : "" });
}

export async function markPhotoEmailSent(customerId: string, actor: string): Promise<Customer> {
  return patchCustomer(customerId, { photo_email_sent_at: nowIso(), photo_email_sent_by: actor });
}

/**
 * The photo team marks the photos as sent when they went out some other way than the site's
 * own photo email (or takes the mark off when it was set by mistake).
 */
export async function setPhotosSent(customerId: string, sent: boolean, actor: string): Promise<Customer> {
  if (sent) return markPhotoEmailSent(customerId, actor);
  return patchCustomer(customerId, { photo_email_sent_at: "", photo_email_sent_by: "" });
}
