// Everything the app can do to the data. Route handlers call these; nothing else writes.

import { randomBytes, randomInt } from "node:crypto";
import { deriveStatus, isLive, liveClaimOf, noticeKind, sameSlot, winnerFor, type SlotKey } from "./booking";
import { MAX_BAGS, bagRef, bagStage, bagTotal, isOpenBag } from "./bags";
import { KIND_LABEL, MAX_CHOICES, MAX_PICKS, parseChoiceImage } from "./choices";
import { REF_MAX, REF_MIN, depositPaid, earlyBirdOf, newRefNo } from "./deposit";
import { owedOf } from "./orderPay";
import { STOCK_ITEMS, saleTotal, testDaysOf, type SaleItems } from "./pos";
import { firstRoundId, hasLaterRound, latestByEmail } from "./rounds";
import { frameLimits, savedOrder } from "./view";
import { computeBalance } from "./pricing";
import { amountToBook, extraTimeUnits, paidAmountOf, pricesFor, productInfo, sessionProduct, wholePrice, type Product } from "./products";
import { MAX_SLIP_BYTES, parseJpegUpload, parseSlipUpload } from "./slips";
import { customerFolderName, findCustomerFolder, folderLink, makeCustomerFolder } from "./drive";
import {
  DEFAULT_STATIONS,
  MAX_STATIONS,
  MAX_STATION_NAME,
  liveStations,
  moveFrom,
  parsePicks,
  placeOf,
  queueNoOf,
  shootStation,
  sortAfter,
  sortToMove,
  checkInStation,
  stationAfterShoot,
} from "./stations";
import { appendBag, patchBag, appendLog, writeSlotOpen,
  appendQueue,
  insertChoice,
  insertClaim,
  insertCustomer,
  insertSlip,
  insertStations,
  loadSnapshot,
  patchChoice,
  patchClaim,
  patchCustomer,
  patchStation,
  recentSnapshot,
  type Snapshot, appendSale, markSaleVoid, appendStock } from "./store";
import { addMinutesIso, nowIso, slotStartMs, todayBangkok } from "./time";
import type { Bag, Choice, ChoiceKind, Claim, ClaimStatus, Customer, Order, Place, QuickSale, Settings, Station, StockItem, StockMove } from "./types";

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
  | { ok: false; reason: "taken" | "closed" | "locked" | "paid_other" | "superseded" };

/** One account cannot fill the sheet: after these, the student is sent to TASA staff. */
export const MAX_SLIPS_PER_CUSTOMER = 10;
export const MAX_BOOKINGS_PER_CUSTOMER = 40;

const tooMany = (what: string) =>
  new ServiceError("too_many", `You have ${what} too many times. Please contact TASA staff.`, 429);

const newId = (prefix: string) => `${prefix}-${randomBytes(5).toString("hex")}`;
const newPassCode = () => randomBytes(18).toString("base64url");
/** The reference number a booking has, or a new one: a booking keeps its number for good. */
const refFor = (snap: Snapshot, claim: Claim | null) => claim?.ref_no || newRefNo(snap.claims, () => randomInt(REF_MIN, REF_MAX + 1));

function blankCustomer(): Omit<Customer, "row"> {
  return {
    id: "", created_at: "", email: "", name: "", student_id: "", program: "", photo_email: "", whatsapp: "",
    minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "", consent_at: "", source: "", pass_code: "",
    arrived_at: "", started_at: "", done_at: "", no_show_at: "", cancelled_at: "", order_saved_at: "",
    o_all_prints: 0, o_free_prints: 0, o_luxury_frames: 0, o_minimal_frames: 0, o_extra_time: 0,
    o_external_print: 0, o_note: "", balance_due: 0, balance_paid: 0, paid_at: "", photo_email_sent_at: "",
    photo_email_sent_by: "", updated_at: "", picks: "", picked_at: "", station: "", station_at: "",
    pay_slip_id: "", pay_amount: 0, pay_status: "", pay_sent_at: "", pay_reason: "", pay_decided_by: "", pay_decided_at: "", paid_transfer: 0,
    round: 1, round_of: "", test: "", product: "", photo_folder_id: "",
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
  // Someone who came more than once changes their latest round.
  const existing = latestByEmail(snap.customers, email);
  refuseFramesOut(snap, existing ?? null, details);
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
  return latestByEmail(after.customers, email)!;
}

/**
 * A frame that has run out cannot be asked for: more than someone already has is refused once
 * the stock left after everyone still to come is used up. Keeping or lowering is always fine.
 */
function refuseFramesOut(snap: Snapshot, c: Customer | null, details: Pick<Details, "minimal_frames" | "luxury_frames">): void {
  const limits = frameLimits(snap, c, Date.now());
  for (const [key, label] of [["minimal_frames", "minimal frame"], ["luxury_frames", "luxury frame"]] as const) {
    const max = limits[key];
    const had = c?.[key] ?? 0;
    if (max === null || details[key] <= had || details[key] <= max) continue;
    const allowed = Math.max(max, had);
    throw new ServiceError(
      "frames_out",
      allowed === 0
        ? `Sorry, ${label}s are sold out. Please choose 0.`
        : `Only ${allowed} ${label}${allowed === 1 ? " is" : "s are"} left to reserve. Please choose ${allowed} or fewer.`,
      409,
    );
  }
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
  /** `keep`: the customer moving their own booking to the other session at the same time
   *  (`switchSession`): allowed when confirmed, and the booking keeps its hold, emails and reminder. */
  opts: { staff?: boolean; confirm?: boolean; product?: Product; keep?: boolean } = {},
): Promise<BookResult> {
  const nowMs = Date.now();
  const wanted: SlotKey = { product: opts.product ?? "studio", date, time };
  /** Whether this slot cannot be booked at all: not in the sheet, or (for a student) not open. */
  const closed = (s: Snapshot) => {
    const slot = s.slots.find((x) => sameSlot(x, wanted));
    if (!slot) return true;
    if (opts.staff) return false;
    if (slotStartMs(date, time) <= nowMs) return true;
    // A test account books only on the test days (their staff-only slots too); nobody else does.
    const testDay = testDaysOf(s.settings).has(date);
    if (s.customers.find((c) => c.id === customerId)?.test === "yes") return !testDay;
    if (testDay) return true;
    return !s.settings.registration_open || !slot.open || !productInfo(s.settings, wanted.product).open;
  };
  // Refused from the remembered copy when there is one, so it costs no read of the sheet.
  const seen = opts.staff ? null : recentSnapshot();
  if (seen && closed(seen)) return { ok: false, reason: "closed" };

  const snap = await loadSnapshot({ fresh: true });
  const customer = findCustomer(snap, customerId);
  if (closed(snap)) return { ok: false, reason: "closed" };

  const existing = liveClaimOf(snap.claims, customerId, nowMs);
  if (existing && sameSlot(existing, wanted)) {
    // Staff putting someone in the slot they hold: booked now, with no deposit unless the box says so.
    if (opts.staff && !opts.confirm && existing.status === "held") {
      const confirmed = await patchClaim(
        existing.claim_id,
        { status: "confirmed", decided_by: actor, decided_at: nowIso(), hold_until: "", reject_reason: "", email_status: "", email_at: "", ref_no: refFor(snap, existing), deposit_at: "", deposit_amount: "" },
        snap,
      );
      return { ok: true, claim: confirmed };
    }
    if (opts.confirm && existing.status !== "confirmed") {
      const now = nowIso();
      const confirmed = await patchClaim(
        existing.claim_id,
        {
          status: "confirmed",
          decided_by: actor,
          decided_at: now,
          hold_until: "",
          reject_reason: "",
          email_status: "",
          email_at: "",
          ref_no: refFor(snap, existing),
          deposit_at: existing.deposit_at || now,
          deposit_amount: bookingAmount(snap.settings, existing, customer),
        },
        snap,
      );
      return { ok: true, claim: confirmed };
    }
    return { ok: true, claim: existing };
  }
  if (existing?.status === "confirmed" && !opts.staff && !opts.keep) return { ok: false, reason: "locked" };
  // A slip pays one session's deposit. A student who has sent one changes session only when the
  // other session's deposit is the same; otherwise staff move them and settle the difference.
  if (
    !opts.staff &&
    !opts.keep &&
    existing?.status === "submitted" &&
    existing.product !== wanted.product &&
    productInfo(snap.settings, existing.product).deposit !== productInfo(snap.settings, wanted.product).deposit
  ) {
    return { ok: false, reason: "paid_other" };
  }

  const holder = winnerFor(snap.claims, wanted, nowMs);
  if (holder) return { ok: false, reason: "taken" };
  if (!opts.staff && snap.claims.filter((c) => c.customer_id === customerId).length >= MAX_BOOKINGS_PER_CUSTOMER) {
    throw tooMany("changed your slot");
  }

  // A change of slot keeps what the customer has already done: a submitted slip, or a
  // confirmation. A slot staff give is booked at once, with no deposit unless the box says so.
  let status: ClaimStatus = "held";
  if (existing?.status === "submitted" && !opts.confirm) status = "submitted";
  else if (opts.confirm || opts.staff || existing?.status === "confirmed") status = "confirmed";
  const holdMinutes = opts.staff ? snap.settings.reject_hold_hours * 60 : snap.settings.hold_minutes;
  const now = nowIso();
  const claimId = newId("B");
  // What was paid moves with the booking; a slot staff give as paid keeps what it costs now.
  const carried = existing && (depositPaid(existing) || existing.status === "submitted") ? bookingAmount(snap.settings, existing, customer) : "";
  await insertClaim(
    {
      claim_id: claimId,
      customer_id: customer.id,
      customer_name: customer.name,
      customer_email: customer.email,
      product: wanted.product,
      date,
      time,
      status,
      claimed_at: now,
      hold_until: status === "held" ? (opts.keep && existing?.hold_until ? existing.hold_until : addMinutesIso(now, holdMinutes)) : "",
      slip_id: existing?.slip_id ?? "",
      reject_reason: "",
      decided_by: opts.confirm ? actor : (existing?.decided_by ?? ""),
      decided_at: opts.confirm ? now : (existing?.decided_at ?? ""),
      created_by: actor,
      updated_at: now,
      email_status: (opts.keep && existing?.email_status) || "",
      email_at: (opts.keep && existing?.email_at) || "",
      reminder_status: (opts.keep && existing?.reminder_status) || "",
      reminder_at: (opts.keep && existing?.reminder_at) || "",
      ref_no: status === "confirmed" ? refFor(snap, existing) : "",
      // A deposit counts only when it was paid: a held slot's rejected or unsent slip does not.
      deposit_at: opts.confirm ? existing?.deposit_at || now : existing && depositPaid(existing) ? existing.deposit_at : existing?.status === "submitted" ? existing.deposit_at : "",
      deposit_amount: carried || (opts.confirm ? String(amountToBook(snap.settings, { product: wanted.product, date }, customer)) : ""),
    },
    snap,
  );

  const after = await loadSnapshot({ fresh: true });
  const mine = findClaim(after, claimId);
  const winner = winnerFor(after.claims, wanted, Date.now());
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

export type SwitchResult = BookResult | { ok: false; reason: "no_booking" | "checked_in" | "overpaid" };

/**
 * The customer moves their own booking to the other session (studio <-> outdoor) at the same day
 * and time: held, slip sent or confirmed, before check-in. It keeps what was paid, the slip, the
 * reference number and a held slot's time left. Refused when the other session is taken then,
 * when the slot has started, or when they paid more than the other session costs (staff refund).
 */
export async function switchSession(customerId: string, actor: string): Promise<SwitchResult> {
  const snap = await loadSnapshot({ fresh: true });
  const customer = findCustomer(snap, customerId);
  const existing = liveClaimOf(snap.claims, customerId, Date.now());
  if (!existing || !["held", "submitted", "confirmed"].includes(existing.status)) return { ok: false, reason: "no_booking" };
  if (customer.arrived_at || customer.cancelled_at) return { ok: false, reason: "checked_in" };
  const to: Product = existing.product === "outdoor" ? "studio" : "outdoor";
  if ((depositPaid(existing) || existing.status === "submitted") && Number(bookingAmount(snap.settings, existing, customer)) > wholePrice(snap.settings, to, customer)) {
    return { ok: false, reason: "overpaid" };
  }
  const result = await bookSlot(customerId, existing.date, existing.time, actor, { product: to, keep: true });
  if (result.ok) {
    await appendLog({
      actor,
      customer_id: customer.id,
      name: customer.name,
      round: customer.round,
      action: "session_change",
      before: `${existing.product} -> ${to}, ${existing.date} ${existing.time}, by the customer`,
    });
  }
  return result;
}

/**
 * What a booking keeps as paid: what it kept already; the deposit setting for a slip sent before
 * amounts were kept; or, for one being paid now, what it costs now (`amountToBook`).
 */
function bookingAmount(settings: Settings, claim: Claim, customer: Customer): string {
  if (claim.deposit_amount) return claim.deposit_amount;
  if (claim.deposit_at) return String(paidAmountOf(settings, claim));
  return String(amountToBook(settings, claim, customer));
}

/**
 * Staff open or close one slot (the `open` cell of its row in the Slots tab). A closed slot
 * cannot be booked by students; a booking already in it stays, and staff can still give it.
 */
export async function setSlotOpen(key: SlotKey, open: boolean, actor: string): Promise<void> {
  if (!(await writeSlotOpen(key, open))) throw new ServiceError("not_found", "That slot is not in the Slots tab. Please refresh the page.", 404);
  await appendLog({ actor, customer_id: "", name: "", round: 0, action: open ? "slot_opened" : "slot_closed", before: `${key.product} ${key.date} ${key.time}` });
}

/** Staff place or move a booking, optionally as already paid. Closed slots are allowed. */
export function staffReserve(customerId: string, date: string, time: string, actor: string, confirm: boolean, product: Product = "studio") {
  return bookSlot(customerId, date, time, actor, { staff: true, confirm, product });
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
  const sentAt = nowIso();
  await insertSlip({ slip_id: slipId, customer_id: customer.id, claim_id: claim.claim_id, created_at: sentAt, bytes });

  // The upload took a moment: make sure the hold did not run out meanwhile.
  const after = await loadSnapshot({ fresh: true });
  const still = liveClaimOf(after.claims, customerId, Date.now());
  if (!still || still.claim_id !== claim.claim_id) throw noHold();
  // Staff may have approved the booking while the slip was uploading: a paid booking stays paid.
  if (still.status === "confirmed") throw locked();
  return patchClaim(
    claim.claim_id,
    {
      status: "submitted",
      slip_id: slipId,
      reject_reason: "",
      hold_until: "",
      email_status: "",
      email_at: "",
      // A clearer picture in place of one still waiting does not make the deposit later.
      deposit_at: still.deposit_at || sentAt,
      // What this slip pays, fixed now: changing the add-ons afterwards does not change it.
      deposit_amount: bookingAmount(after.settings, still, customer),
    },
    after,
  );
}

// ── staff decisions ─────────────────────────────────────────────────────────

function requireStanding(snap: Snapshot, claim: Claim): void {
  const nowMs = Date.now();
  if (!isLive(claim, nowMs) || winnerFor(snap.claims, claim, nowMs)?.claim_id !== claim.claim_id) {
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
  const now = nowIso();
  const updated = await patchClaim(
    claimId,
    {
      status: "confirmed",
      decided_by: actor,
      decided_at: now,
      reject_reason: "",
      hold_until: "",
      // The email outcome is cleared with the decision, so an old one never shows against a new decision.
      email_status: "",
      email_at: "",
      ref_no: refFor(snap, claim),
      deposit_at: claim.deposit_at || now,
      deposit_amount: bookingAmount(snap.settings, claim, customer),
    },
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
      deposit_at: "", // that was not a deposit: the next slip is the one that counts
      deposit_amount: "",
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

export type ProgressAction = "arrive" | "start" | "done" | "no_show" | "undo" | "reset";

/**
 * What a reset (and a withdrawal) clears: check-in, shoot, station, no-show, the saved order
 * and the cash typed in. A slip the customer attached stays, with what it paid.
 */
function resetPatch(c: Customer): Partial<Customer> {
  return {
    arrived_at: "",
    started_at: "",
    done_at: "",
    no_show_at: "",
    station: "",
    station_at: "",
    order_saved_at: "",
    o_all_prints: 0,
    o_free_prints: 0,
    o_luxury_frames: 0,
    o_minimal_frames: 0,
    o_extra_time: 0,
    o_external_print: 0,
    balance_due: 0,
    balance_paid: 0,
    paid_at: c.paid_transfer > 0 ? c.paid_at : "",
  };
}

/** What a reset (or a withdrawal) takes away, in words, for the Log tab. */
function beforeReset(snap: Snapshot, c: Customer, live: Station[], slip: "kept" | "cleared" = "kept"): string {
  const status = deriveStatus(c, liveClaimOf(snap.claims, c.id, Date.now()), Date.now());
  const at = live.find((s) => s.id === c.station)?.name;
  return [
    `was ${status}${at ? ` at ${at}` : ""}`,
    c.order_saved_at ? `order ${c.balance_due} ฿` : "no order saved",
    `cash ${c.balance_paid} ฿`,
    c.paid_transfer > 0 ? `slip ${c.paid_transfer} ฿ (${slip})` : "",
    c.pay_status === "waiting" ? `slip for ${c.pay_amount} ฿ waiting (${slip})` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export async function progress(customerId: string, action: ProgressAction, actor: string): Promise<Customer> {
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  const now = nowIso();
  // The deposit keeps a time slot; it is not needed to come. Someone without one is checked in
  // without a slot and pays it all at the booth.
  const checksIn = action === "arrive" || action === "start" || action === "done";
  const live = liveStations(snap.stations);
  // An outdoor session shoots at its own camera, when the team has one.
  const product = sessionProduct(c, liveClaimOf(snap.claims, c.id, Date.now()));
  // Each step that changes where the person stands notes the station with it, in the same
  // write. A button pressed a second time changes nothing, so it leaves them where they are.
  const at = (station: string): Partial<Customer> => ({ station, station_at: now });
  let patch: Partial<Customer> = {};
  if (action === "arrive") {
    patch = { arrived_at: c.arrived_at || now, no_show_at: "", ...(c.arrived_at ? {} : at(checkInStation(live))) };
  } else if (action === "start") {
    patch = { arrived_at: c.arrived_at || now, started_at: c.started_at || now, no_show_at: "", ...(c.started_at ? {} : at(shootStation(live, product))) };
  } else if (action === "done") {
    patch = {
      arrived_at: c.arrived_at || now,
      started_at: c.started_at || now,
      done_at: c.done_at || now,
      no_show_at: "",
      ...(c.done_at ? {} : at(stationAfterShoot(live, product))),
    };
  } else if (action === "no_show") {
    patch = { no_show_at: now };
  } else if (action === "reset") {
    // Back to before check-in in one press, and the order with it: the visit is paid again.
    // Cash typed by staff goes; a slip the customer sent stays with what it paid, because it
    // is a transfer that happened. The queue line stays, so checking in again gives the same
    // number. What was there goes into the Log tab first, so nothing is lost without a trace.
    patch = resetPatch(c);
    await appendLog({ actor, customer_id: c.id, name: c.name, round: c.round, action: "reset", before: beforeReset(snap, c, live) });
  } else {
    // step back once: undo whatever happened last
    if (c.no_show_at) patch = { no_show_at: "" };
    else if (c.done_at) patch = { done_at: "", ...at(shootStation(live, product)) };
    else if (c.started_at) patch = { started_at: "", ...at(shootStation(live, product)) }; // back to waiting at the camera
    else if (c.arrived_at) patch = { arrived_at: "", ...at("") };
  }
  // Checking in opens the session's order, if staff have not saved one: the package and the
  // add-ons they asked for, less a paid deposit. The customer's phone then shows the amount and
  // the QR at the Payment station. Staff can still change it in Order & payment.
  if (checksIn && !c.order_saved_at) {
    const claim = liveClaimOf(snap.claims, c.id, Date.now());
    const product = sessionProduct(c, claim);
    const order = savedOrder(snap.settings, c, product, earlyBirdOf(snap.settings, claim, Date.now()).state === "yes");
    patch = {
      ...patch,
      order_saved_at: now,
      o_all_prints: order.all_prints,
      o_free_prints: order.free_prints,
      o_luxury_frames: order.luxury_frames,
      o_minimal_frames: order.minimal_frames,
      o_extra_time: order.extra_time,
      o_external_print: order.external_print,
      balance_due: computeBalance(pricesFor(snap.settings, product, claim), order, depositPaid(claim)).due,
    };
  }
  // A shoot that ran over its length: Done adds a unit of extra time for each started block
  // over (extra_time_minutes), to the order and to what they owe. It never lowers extra time
  // staff already put in, and pressing Done again changes nothing.
  if (action === "done" && !c.done_at && c.started_at) {
    const claim = liveClaimOf(snap.claims, c.id, Date.now());
    const order = savedOrder(snap.settings, c, product, earlyBirdOf(snap.settings, claim, Date.now()).state === "yes");
    const units = extraTimeUnits(snap.settings, product, c.started_at, Date.parse(now));
    if (units > order.extra_time) {
      patch = {
        ...patch,
        order_saved_at: c.order_saved_at || now,
        o_extra_time: units,
        balance_due: computeBalance(pricesFor(snap.settings, product, claim), { ...order, extra_time: units }, depositPaid(claim)).due,
      };
    }
  }
  // Being at the booth comes with a queue number: a line in the Queue tab, the first time
  // this person is noted as here on a day. It is added before the change itself, so a failure
  // in between leaves a number without a check-in (pressing the button again finds it), never
  // a check-in without a number. Undoing a check-in keeps the line, and so the number.
  if (checksIn) {
    const day = (patch.arrived_at ?? c.arrived_at).slice(0, 10);
    if (day && queueNoOf(snap.queue, c.id, day) === null) await appendQueue(day, c.id);
  }
  return patchCustomer(customerId, patch, snap);
}

// ── props and poses ─────────────────────────────────────────────────────────

/**
 * Saves the props and poses chosen for a customer; an empty list means "none", which also
 * counts as having chosen. With `self` it is the customer on their own pass: allowed from
 * the moment the booking is confirmed (or they are checked in) until the shoot starts.
 */
/** Where a customer is on the booth day as the sheet stands now. */
function placeNow(snap: Snapshot, c: Customer, live: Station[]): Place | null {
  const nowMs = Date.now();
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  return placeOf({ status: deriveStatus(c, claim, nowMs), station: c.station, product: sessionProduct(c, claim) }, live);
}

/**
 * Staff send a customer on to the next station, or back one. This never changes what has
 * happened to them (checked in, shot): where a move would, there is none, and the button for
 * that step is the one to press.
 */
export async function moveCustomer(customerId: string, to: "next" | "back", actor: string, from?: string): Promise<Customer> {
  void actor;
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  const nowMs = Date.now();
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  const status = deriveStatus(c, claim, nowMs);
  const product = sessionProduct(c, claim);
  const live = liveStations(snap.stations);
  // `from` is the station the button was on. Another phone may have moved them since that
  // screen was drawn: pressing "Next" there must not send them on a second time.
  if (from !== undefined && placeOf({ status, station: c.station, product }, live)?.id !== from) {
    throw new ServiceError("moved", "Someone else has just moved them. Look at the board again before you press.", 409);
  }
  const station = moveFrom({ status, station: c.station, product }, to, live);
  if (station === null) {
    throw new ServiceError("no_move", "They cannot be moved that way from where they are. Please refresh the page.", 409);
  }
  return patchCustomer(customerId, { station, station_at: nowIso() }, snap);
}

/**
 * Saves the props and poses a customer chose. `advance` is for staff at the props station:
 * the customer is sent on to the next station in the same write.
 */
export async function setPicks(customerId: string, wanted: string[], by: { self: boolean; advance?: boolean }): Promise<Customer> {
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  if (by.self && !canPickSelf(snap, c)) {
    throw new ServiceError("locked", "Your choices cannot be changed here now. Please tell the TASA staff at the booth.", 409);
  }
  const picks = parsePicks(wanted.join(","));
  if (picks.length > MAX_PICKS) throw new ServiceError("too_many", `Please choose at most ${MAX_PICKS}.`);
  const had = new Set(parsePicks(c.picks));
  for (const id of picks) {
    const choice = snap.choices.find((x) => x.id === id);
    // A hidden choice can be kept by someone who already had it, not picked afresh.
    if (!choice || (!choice.active && !had.has(id))) {
      throw new ServiceError("unknown_choice", "One of those choices is no longer offered. Please look at the list again.", 409);
    }
  }
  const patch: Partial<Customer> = { picks: picks.join(","), picked_at: nowIso() };
  if (by.advance && !by.self) {
    const live = liveStations(snap.stations);
    const place = placeNow(snap, c, live);
    const nowMs = Date.now();
    const claim = liveClaimOf(snap.claims, c.id, nowMs);
    const status = deriveStatus(c, claim, nowMs);
    const next = place?.kind === "choose" ? moveFrom({ status, station: c.station, product: sessionProduct(c, claim) }, "next", live) : null;
    if (next !== null) {
      patch.station = next;
      patch.station_at = patch.picked_at;
    }
  }
  return patchCustomer(customerId, patch, snap);
}

// ── the stations themselves ─────────────────────────────────────────────────

function stationName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) throw new ServiceError("invalid", "Please give the station a name.");
  if (name.length > MAX_STATION_NAME) throw new ServiceError("invalid", `Please keep the name to ${MAX_STATION_NAME} letters.`);
  return name;
}

function requireFreeStationName(live: Station[], name: string, except: string | null): void {
  const taken = live.find((s) => s.id !== except && s.name.toLowerCase() === name.toLowerCase());
  if (taken) throw new ServiceError("exists", `There is already a station called "${taken.name}".`, 409);
}

const tooManyStations = () => new ServiceError("too_many", `There can be at most ${MAX_STATIONS} stations. Remove one first.`, 409);

/**
 * The stations as rows of the sheet. Until the team changes something the tab is empty and
 * the four built-in stations are used; before the first change they are written into it, so
 * that every station is a row that can be renamed, moved or removed.
 */
async function stationsForEdit(snap: Snapshot): Promise<Snapshot> {
  if (snap.stations.length > 0) return snap;
  const now = nowIso();
  await insertStations(DEFAULT_STATIONS.map(({ row: _row, ...s }) => ({ ...s, created_at: now, updated_at: now })));
  // The store has put the rows into its snapshot: this is not another read of the sheet.
  const after = await loadSnapshot();
  return after.stations.length > 0 ? after : loadSnapshot({ fresh: true });
}

/** How many people are at a station today: checked in today, and standing there now. */
function peopleAt(snap: Snapshot, stationId: string, live: Station[]): number {
  const today = todayBangkok(Date.now());
  return snap.customers.filter((c) => c.arrived_at.slice(0, 10) === today && placeNow(snap, c, live)?.id === stationId).length;
}

/** Adds a station: a plain step, placed after the station given or at the end. */
export async function addStation(input: { name: string; after?: string; outdoor_camera?: boolean }, actor: string): Promise<Station> {
  void actor;
  const name = stationName(input.name);
  // Refused from the stations as they stand, before the built-in ones are written.
  const first = await loadSnapshot({ fresh: true });
  const before = liveStations(first.stations);
  if (before.length >= MAX_STATIONS) throw tooManyStations();
  requireFreeStationName(before, name, null);
  // The outdoor session may have one camera of its own; a second one is refused.
  if (input.outdoor_camera && first.stations.some((s) => s.kind === "shoot" && s.product === "outdoor" && s.active)) {
    throw new ServiceError("exists", "There is already a camera for the outdoor session. Rename that one instead.", 409);
  }
  const snap = await stationsForEdit(first);
  const live = liveStations(snap.stations);
  const now = nowIso();
  const station: Omit<Station, "row"> = {
    id: newId("ST"),
    name,
    kind: input.outdoor_camera ? "shoot" : "step",
    sort: sortAfter(live, input.after ?? ""),
    active: true,
    created_at: now,
    updated_at: now,
    product: input.outdoor_camera ? "outdoor" : "",
  };
  await insertStations([station]);
  const found = (s: Snapshot) => s.stations.find((x) => x.id === station.id);
  const added = found(await loadSnapshot()) ?? found(await loadSnapshot({ fresh: true }));
  if (!added) throw new ServiceError("not_saved", "The new station could not be read back. Please refresh the page.", 500);
  return added;
}

/**
 * Changes a station: a new name, one place up or down, or removed and brought back. A removed
 * station stays in the sheet, switched off. The check-in desk and the camera cannot be removed.
 */
export async function updateStation(
  id: string,
  patch: { name?: string; active?: boolean; move?: "up" | "down"; product?: Station["product"] },
  actor: string,
): Promise<Station> {
  void actor;
  const name = patch.name === undefined ? undefined : stationName(patch.name);
  const first = await loadSnapshot({ fresh: true });
  const known = (first.stations.length > 0 ? first.stations : DEFAULT_STATIONS).find((s) => s.id === id);
  if (!known) throw new ServiceError("not_found", "That station is not in the sheet. Please refresh the page.", 404);
  const liveNow = liveStations(first.stations);
  // Everything that can refuse does so here, before the built-in stations are written.
  if (name !== undefined) requireFreeStationName(liveNow, name, id);
  const outdoorCamera = known.kind === "shoot" && known.product === "outdoor";
  if (patch.product !== undefined && (known.kind === "checkin" || known.kind === "shoot")) {
    // Everyone checks in; each camera keeps the session it is for.
    throw new ServiceError("required", `"${known.name}" is for ${known.kind === "checkin" ? "everyone" : outdoorCamera ? "the outdoor session" : "the studio"} and stays that way.`, 409);
  }
  if (patch.active === false) {
    if (known.kind === "checkin" || (known.kind === "shoot" && !outdoorCamera)) {
      throw new ServiceError("required", `The booth cannot run without "${known.name}". You can rename it instead.`, 409);
    }
    const here = peopleAt(first, id, liveNow);
    if (here > 0) {
      throw new ServiceError("in_use", `${here === 1 ? "Someone is" : `${here} people are`} at "${known.name}" right now. Move them on first.`, 409);
    }
  }
  if (patch.active === true && !liveNow.some((s) => s.id === id) && liveNow.length >= MAX_STATIONS) throw tooManyStations();
  const sort = patch.move ? sortToMove(liveNow, id, patch.move) : undefined;
  if (sort === null) throw new ServiceError("no_move", "That station cannot move further that way.", 409);

  const snap = await stationsForEdit(first);
  return patchStation(id, { name, active: patch.active, sort, product: patch.product }, snap);
}

/** Whether a customer may choose on their own pass right now: confirmed or checked in, shoot not started. */
export function canPickSelf(snap: Snapshot, c: Customer): boolean {
  const nowMs = Date.now();
  const status = deriveStatus(c, liveClaimOf(snap.claims, c.id, nowMs), nowMs);
  return status === "confirmed" || status === "arrived";
}

function requireFreeName(snap: Snapshot, kind: ChoiceKind, name: string, except: string | null): void {
  const taken = snap.choices.find((c) => c.kind === kind && c.id !== except && c.name.toLowerCase() === name.toLowerCase());
  if (!taken) return;
  const what = KIND_LABEL[kind].one.toLowerCase();
  throw new ServiceError("exists", `There is already a ${what} called "${taken.name}"${taken.active ? "" : " (hidden: show it again instead)"}.`, 409);
}

/** Staff add a prop or a pose, with a picture or without. `image` is a JPEG data URL. */
export async function addChoice(input: { kind: ChoiceKind; name: string; image?: string }, actor: string): Promise<Choice> {
  void actor;
  const image = input.image ? parseChoiceImage(input.image) : null; // throws before anything is read or written
  const name = input.name.trim();
  if (!name) throw new ServiceError("invalid", "Please give it a name.");
  const snap = await loadSnapshot({ fresh: true });
  if (snap.choices.length >= MAX_CHOICES) {
    throw new ServiceError("too_many", `There are already ${MAX_CHOICES} props and poses. Rename or reuse one instead.`, 409);
  }
  requireFreeName(snap, input.kind, name, null);
  const id = newId("K");
  const sort = Math.max(0, ...snap.choices.map((c) => c.sort)) + 1;
  await insertChoice({ id, kind: input.kind, name, active: true, sort, created_at: nowIso(), image });
  // The store has put the new row into its snapshot, so this is not another read of the sheet.
  const found = (s: Snapshot) => s.choices.find((c) => c.id === id);
  const added = found(await loadSnapshot()) ?? found(await loadSnapshot({ fresh: true }));
  if (!added) throw new ServiceError("not_saved", "The new choice could not be read back. Please refresh the page.", 500);
  return added;
}

/** Staff rename a choice, hide it or show it again, or give it a new picture. */
export async function updateChoice(id: string, patch: { name?: string; active?: boolean; image?: string }, actor: string): Promise<Choice> {
  void actor;
  const image = patch.image ? parseChoiceImage(patch.image) : undefined;
  const snap = await loadSnapshot({ fresh: true });
  const current = snap.choices.find((c) => c.id === id);
  if (!current) throw new ServiceError("not_found", "That prop or pose is not in the sheet.", 404);
  const name = patch.name?.trim();
  if (name !== undefined) {
    if (!name) throw new ServiceError("invalid", "Please give it a name.");
    requireFreeName(snap, current.kind, name, id);
  }
  return patchChoice(id, { name, active: patch.active, image }, snap);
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
  const balance = computeBalance(pricesFor(snap.settings, sessionProduct(current, claim), claim), order, depositPaid(claim));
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
      // print) keeps it, so the day's takings do not move to the day of the correction. An
      // approved transfer slip is a payment too, and the form never changes it.
      paid_at: order.balance_paid + current.paid_transfer > 0 ? current.paid_at || now : "",
    },
    snap,
  );
}

// ── paying the rest of the order by slip ────────────────────────────────────

/**
 * The customer sends a PromptPay slip for what they still owe on the order staff saved. It
 * waits for staff like a deposit slip. A new slip replaces one that is still waiting.
 */
export async function submitOrderSlip(customerId: string, upload: string): Promise<Customer> {
  const bytes = parseSlipUpload(upload); // throws before anything is read or written
  const check = (snap: Snapshot): number => {
    const c = findCustomer(snap, customerId);
    const claim = liveClaimOf(snap.claims, customerId, Date.now());
    if (claim && claim.status !== "confirmed") {
      throw new ServiceError("deposit_first", "Staff have not accepted your deposit yet. Ask them to check it, or pay at the booth.", 409);
    }
    const owed = owedOf(c);
    if (owed <= 0) throw new ServiceError("nothing_owed", "There is nothing to pay right now.", 409);
    return owed;
  };

  const snap = await loadSnapshot({ fresh: true });
  check(snap);
  if ((snap.slipCounts.get(customerId) ?? 0) >= MAX_SLIPS_PER_CUSTOMER) throw tooMany("uploaded a slip");
  const slipId = newId("P");
  const sentAt = nowIso();
  await insertSlip({ slip_id: slipId, customer_id: customerId, claim_id: "order", created_at: sentAt, bytes });

  // Staff may have taken the money, or changed the order, while the picture was uploading.
  const after = await loadSnapshot({ fresh: true });
  const owed = check(after);
  return patchCustomer(
    customerId,
    { pay_slip_id: slipId, pay_amount: owed, pay_status: "waiting", pay_sent_at: sentAt, pay_reason: "", pay_decided_by: "", pay_decided_at: "" },
    after,
  );
}

/**
 * Staff accept or reject the latest slip for the order. `slipId` is the slip they looked at:
 * when the customer has sent another one since, or it was decided already, nothing changes.
 */
export async function decideOrderSlip(customerId: string, slipId: string, action: "approve" | "reject", reason: string, actor: string): Promise<Customer> {
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  if (!slipId || c.pay_slip_id !== slipId || c.pay_status !== "waiting") {
    throw new ServiceError("slip_changed", "This slip was replaced or decided a moment ago. Please look again.", 409);
  }
  const now = nowIso();
  const decided = { pay_decided_by: actor, pay_decided_at: now };
  if (action === "reject") {
    return patchCustomer(customerId, { ...decided, pay_status: "rejected", pay_reason: reason.trim() || "The slip could not be accepted." }, snap);
  }
  return patchCustomer(customerId, { ...decided, pay_status: "approved", pay_reason: "", paid_transfer: c.paid_transfer + c.pay_amount, paid_at: c.paid_at || now }, snap);
}

/** Staff withdraw a customer entirely (or bring them back). Their slot is freed. */
/**
 * Withdraws a customer, or brings them back. Withdrawing frees their slot and resets everything
 * else, the money paid by slip too, and goes in the Log tab. Bringing them back starts them
 * clean: registered, no slot, nothing paid.
 */
export async function setCancelled(customerId: string, cancelled: boolean, actor: string): Promise<Customer> {
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  if (!cancelled) return patchCustomer(customerId, { cancelled_at: "" });
  const claim = liveClaimOf(snap.claims, customerId, Date.now());
  const before = `${beforeReset(snap, c, liveStations(snap.stations), "cleared")}${claim ? `; booking ${claim.date} ${claim.time} ${claim.status}${claim.ref_no ? ` ${claim.ref_no}` : ""} cancelled` : ""}`;
  await appendLog({ actor, customer_id: c.id, name: c.name, round: c.round, action: "withdraw", before });
  if (claim) await patchClaim(claim.claim_id, { status: "cancelled", decided_by: actor, decided_at: nowIso() }, snap);
  // Withdrawing removes every payment from the record too: the slip pictures stay in the Slips
  // tab, and the Log line says what was there.
  return patchCustomer(customerId, {
    cancelled_at: nowIso(),
    ...resetPatch(c),
    paid_at: "",
    pay_slip_id: "",
    pay_amount: 0,
    pay_status: "",
    pay_sent_at: "",
    pay_reason: "",
    pay_decided_by: "",
    pay_decided_at: "",
    paid_transfer: 0,
  });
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

// ── coming again ────────────────────────────────────────────────────────────

/**
 * Staff put someone who finished a round into the next one: a new row for the same person,
 * checked in at once with a new queue number, and an order of its own (a new session at the
 * package price). The round before stays as it is.
 *
 * Only the latest round can start another, once it is done and settled: its order saved,
 * nothing owed, and no slip for it waiting. A round's money is then never left open behind a
 * newer one that the customer's own page has moved on to.
 */
export async function nextRound(customerId: string, actor: string, opts: { checkIn?: boolean; product?: Product } = {}): Promise<Customer> {
  const checkIn = opts.checkIn ?? true;
  const product: Product = opts.product === "outdoor" ? "outdoor" : "studio";
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  if (c.cancelled_at || !c.done_at) {
    throw new ServiceError("not_done", `${c.name}'s session ${c.round} is not finished yet: its shoot must be done first.`, 409);
  }
  if (hasLaterRound(snap.customers, c)) {
    throw new ServiceError("not_latest", `${c.name} already has a later session. Open that card.`, 409);
  }
  if (!c.order_saved_at || owedOf(c) > 0 || c.pay_status === "waiting") {
    throw new ServiceError(
      "round_open",
      `Session ${c.round} must be paid first: save ${c.name}'s order, then approve their slip or take the money.`,
      409,
    );
  }
  const now = nowIso();
  const round = c.round + 1;
  const id = newId("C");
  await appendLog({ actor, customer_id: c.id, name: c.name, round: c.round, action: "new_session", before: `session ${round} (${product}) started as ${id}${checkIn ? ", checked in" : ", by the customer"}` });
  await insertCustomer(
    {
      ...blankCustomer(),
      id,
      created_at: now,
      email: c.email,
      name: c.name,
      student_id: c.student_id,
      program: c.program,
      photo_email: c.photo_email,
      whatsapp: c.whatsapp,
      consent_at: c.consent_at,
      source: c.source,
      pass_code: newPassCode(),
      o_note: `Round ${round}, started by ${actor}`,
      round,
      round_of: firstRoundId(c),
      test: c.test,
      product,
    },
    snap,
  );
  // If two staff pressed at once, the first row counts: carry on with whichever that is.
  const after = await loadSnapshot();
  const mine = after.customers.find((x) => x.round_of === firstRoundId(c) && x.round === round) ?? findCustomer(await loadSnapshot({ fresh: true }), id);
  return checkIn ? progress(mine.id, "arrive", actor) : mine;
}

/**
 * A customer starts their next round from their own page, under the same rules as staff. It
 * does not check them in: they may not be at the booth yet. Staff press Arrived when they come.
 */
export async function startOwnRound(signInEmail: string, product: Product = "studio"): Promise<Customer> {
  const email = signInEmail.trim().toLowerCase();
  const snap = await loadSnapshot({ fresh: true });
  const latest = latestByEmail(snap.customers, email);
  if (!latest) throw new ServiceError("not_registered", "Register first.", 409);
  // A customer chooses among the sessions on offer; staff may start either at the booth.
  if (!productInfo(snap.settings, product).open) {
    throw new ServiceError("closed", `The ${productInfo(snap.settings, product).name.toLowerCase()} cannot be booked now. Please choose the other one.`, 409);
  }
  return nextRound(latest.id, email, { checkIn: false, product });
}

// ── the POS: quick sales and stock ──────────────────────────────────────────

const MAX_SALE_ITEMS = 50;

/** Staff sell frames or prints on their own, outside a session's order: priced from the Settings tab. */
export async function recordSale(
  input: SaleItems & { method: "cash" | "promptpay"; note: string },
  actor: string,
): Promise<QuickSale> {
  const items = {
    minimal_frames: wholeCount(input.minimal_frames),
    luxury_frames: wholeCount(input.luxury_frames),
    extra_prints: wholeCount(input.extra_prints),
    external_prints: wholeCount(input.external_prints),
  };
  const count = items.minimal_frames + items.luxury_frames + items.extra_prints + items.external_prints;
  if (count === 0) throw new ServiceError("empty", "Add at least one item to the sale.", 400);
  if (count > MAX_SALE_ITEMS) throw new ServiceError("invalid", `One sale holds at most ${MAX_SALE_ITEMS} items.`, 400);
  const snap = await loadSnapshot();
  const sale: Omit<QuickSale, "row"> = {
    sale_id: newId("Q"),
    at: nowIso(),
    by: actor,
    ...items,
    total: saleTotal(snap.settings, items),
    method: input.method === "promptpay" ? "promptpay" : "cash",
    note: input.note.trim().slice(0, 300),
    void_at: "",
    void_by: "",
  };
  await appendSale(sale);
  return { ...sale, row: 0 };
}

/** "1 minimal frame, 2 prints": what a quick sale holds, for a note or the Log tab. */
export function saleWords(x: SaleItems): string {
  const n = (k: number, one: string) => (k > 0 ? `${k} ${one}${k > 1 ? "s" : ""}` : "");
  return [n(x.minimal_frames, "minimal frame"), n(x.luxury_frames, "luxury frame"), n(x.extra_prints, "print"), n(x.external_prints, "external print")]
    .filter(Boolean)
    .join(", ");
}

const MAX_ORDER_ITEM = 99; // the order form's own limit

/**
 * A quick sale put on a customer's bill: the frames and prints join the order of the session
 * they checked in for, and what they owe goes up by the sale's price. It shows on their phone
 * with the PromptPay QR, and they pay it with the rest of the order. Stock is counted through
 * the order, so no row goes in the Sales tab.
 */
export async function addSaleToBill(
  customerId: string,
  input: SaleItems & { note: string },
  actor: string,
): Promise<{ customer: Customer; added: number; owed: number }> {
  const items = {
    minimal_frames: wholeCount(input.minimal_frames),
    luxury_frames: wholeCount(input.luxury_frames),
    extra_prints: wholeCount(input.extra_prints),
    external_prints: wholeCount(input.external_prints),
  };
  const count = items.minimal_frames + items.luxury_frames + items.extra_prints + items.external_prints;
  if (count === 0) throw new ServiceError("empty", "Add at least one item to the sale.", 400);
  if (count > MAX_SALE_ITEMS) throw new ServiceError("invalid", `One sale holds at most ${MAX_SALE_ITEMS} items.`, 400);

  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  // Only an order of someone at the booth counts for the day's takings and the stock.
  if (c.cancelled_at || !c.arrived_at) {
    throw new ServiceError("not_here", `${c.name} has not checked in for this session, so it cannot go on their bill. Take the money now instead.`, 409);
  }
  const claim = liveClaimOf(snap.claims, c.id, Date.now());
  const product = sessionProduct(c, claim);
  const before = savedOrder(snap.settings, c, product, earlyBirdOf(snap.settings, claim, Date.now()).state === "yes");
  const order = {
    ...before,
    minimal_frames: before.minimal_frames + items.minimal_frames,
    luxury_frames: before.luxury_frames + items.luxury_frames,
    all_prints: before.all_prints + items.extra_prints,
    external_print: before.external_print + items.external_prints,
  };
  if ([order.minimal_frames, order.luxury_frames, order.all_prints, order.external_print].some((n) => n > MAX_ORDER_ITEM)) {
    throw new ServiceError("invalid", `An order holds at most ${MAX_ORDER_ITEM} of each item.`, 400);
  }
  const prices = pricesFor(snap.settings, product, claim);
  const due = computeBalance(prices, order, depositPaid(claim)).due;
  const owedBefore = owedOf(c);
  const what = saleWords(items);
  const note = input.note.trim().slice(0, 300);
  const line = `Quick sale: ${what}${note ? ` (${note})` : ""}`;
  const now = nowIso();
  const customer = await patchCustomer(
    c.id,
    {
      order_saved_at: c.order_saved_at || now,
      o_all_prints: order.all_prints,
      o_free_prints: order.free_prints,
      o_luxury_frames: order.luxury_frames,
      o_minimal_frames: order.minimal_frames,
      o_extra_time: order.extra_time,
      o_external_print: order.external_print,
      o_note: (c.o_note ? `${c.o_note} · ${line}` : line).slice(0, 1000),
      balance_due: due,
    },
    snap,
  );
  const owed = owedOf(customer);
  const added = Math.max(0, due - (c.order_saved_at ? c.balance_due : computeBalance(prices, before, depositPaid(claim)).due));
  await appendLog({ actor, customer_id: c.id, name: c.name, round: c.round, action: "bill_sale", before: `${what}, ${added} ฿ on the bill; owed ${owedBefore} ฿ before, ${owed} ฿ after` });
  return { customer, added, owed };
}

/** Cancels a quick sale made by mistake: it stops counting, and its stock comes back. The row stays. */
export async function voidSale(saleId: string, actor: string): Promise<void> {
  const snap = await loadSnapshot({ fresh: true });
  const sale = (snap.sales ?? []).find((s) => s.sale_id === saleId);
  if (!sale) throw new ServiceError("not_found", "That sale is not in the sheet. Please refresh the page.", 404);
  if (sale.void_at) throw new ServiceError("already_void", "That sale was voided already.", 409);
  await markSaleVoid(sale.row, nowIso(), actor);
}

/** Staff enter stock received (a positive number) or a correction (either way). */
export async function addStock(input: { item: StockItem; qty: number; note: string }, actor: string): Promise<StockMove> {
  if (!STOCK_ITEMS.some((s) => s.item === input.item)) throw new ServiceError("invalid", "Choose an item.", 400);
  const qty = Math.trunc(Number(input.qty));
  if (!Number.isFinite(qty) || qty === 0 || Math.abs(qty) > 10_000) throw new ServiceError("invalid", "Type how many, for example 20 (or -2 to take some off).", 400);
  const move: Omit<StockMove, "row"> = { at: nowIso(), by: actor, item: input.item, qty, note: input.note.trim().slice(0, 300) };
  await appendStock(move);
  return { ...move, row: 0 };
}

function wholeCount(n: number): number {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) && v > 0 ? v : 0;
}

// ── bag drop-off ────────────────────────────────────────────────────────────

/** The person's open drop-off (not cancelled, not given back), if they have one. */
const openBagOf = (snap: Snapshot, personId: string): Bag | null =>
  [...(snap.bags ?? [])].reverse().find((b) => b.customer_id === personId && isOpenBag(b)) ?? null;

function findBag(snap: Snapshot, bagId: string): Bag {
  const bag = (snap.bags ?? []).find((b) => b.bag_id === bagId);
  if (!bag) throw new ServiceError("not_found", "That bag drop-off is not in the sheet. Please refresh the page.", 404);
  return bag;
}

/**
 * A registered customer asks to leave bags at the booth: how many (one price a bag), and a phone
 * number staff can call. It is paid by PromptPay (see `submitBagSlip`) or in cash at the desk.
 * One open drop-off per person, whichever of their sessions asks.
 */
export async function requestBag(customerId: string, input: { bags: number; phone: string }): Promise<Bag> {
  const count = wholeCount(input.bags);
  const phone = String(input.phone ?? "").trim().slice(0, 40);
  if (count === 0) throw new ServiceError("invalid", "Choose at least one bag.", 400);
  if (count > MAX_BAGS) throw new ServiceError("invalid", `One drop-off holds at most ${MAX_BAGS} bags.`, 400);
  if (!/\d{6}/.test(phone.replace(/\D/g, ""))) throw new ServiceError("invalid", "Please enter a phone number staff can call.", 400);

  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  const person = firstRoundId(c);
  if (openBagOf(snap, person)) throw new ServiceError("bag_open", "You already have a bag drop-off. It is on your page.", 409);
  if (!snap.settings.bag_open) throw new ServiceError("closed", "Bag drop-off is closed right now. Please ask TASA staff.", 403);
  if ((snap.bags ?? []).filter((b) => b.customer_id === person).length >= MAX_BOOKINGS_PER_CUSTOMER) throw tooMany("asked for a bag drop-off");

  const bagId = newId("G");
  await appendBag({
    bag_id: bagId,
    customer_id: person,
    name: c.name,
    phone,
    bags: count,
    total: bagTotal(snap.settings, count),
    created_at: nowIso(),
    status: "requested",
    slip_id: "", slip_at: "", reason: "", method: "", decided_by: "", decided_at: "", ref_no: "",
    dropped_at: "", dropped_by: "", returned_at: "", returned_by: "", cancelled_at: "", cancelled_by: "", photo_id: "",
  });
  // Two requests sent at once: the first row stands, the other is cancelled.
  const after = await loadSnapshot({ fresh: true });
  const mine = findBag(after, bagId);
  const first = (after.bags ?? []).find((b) => b.customer_id === person && isOpenBag(b));
  if (first && first.bag_id !== bagId) {
    await patchBag(mine.row, { status: "cancelled", cancelled_at: nowIso(), cancelled_by: "sent twice" });
    return first;
  }
  return mine;
}

/** The customer sends the PromptPay slip for their drop-off. A new slip replaces one still waiting. */
export async function submitBagSlip(customerId: string, upload: string): Promise<Bag> {
  const bytes = parseSlipUpload(upload); // throws before anything is read or written
  const check = (snap: Snapshot): Bag => {
    const bag = openBagOf(snap, firstRoundId(findCustomer(snap, customerId)));
    if (!bag) throw new ServiceError("no_bag", "You have no bag drop-off to pay for.", 409);
    if (bag.status === "paid") throw new ServiceError("paid", "Your bag drop-off is paid already.", 409);
    return bag;
  };
  const snap = await loadSnapshot({ fresh: true });
  const bag = check(snap);
  if ((snap.slipCounts.get(bag.customer_id) ?? 0) >= MAX_SLIPS_PER_CUSTOMER) throw tooMany("uploaded a slip");
  const slipId = newId("P");
  const sentAt = nowIso();
  await insertSlip({ slip_id: slipId, customer_id: bag.customer_id, claim_id: bag.bag_id, created_at: sentAt, bytes });
  // Staff may have taken cash, or cancelled it, while the picture was uploading.
  const now = check(await loadSnapshot({ fresh: true }));
  const changes = { status: "waiting", slip_id: slipId, slip_at: sentAt, reason: "", decided_by: "", decided_at: "" } as const;
  await patchBag(now.row, changes);
  return { ...now, ...changes };
}

/** The customer cancels a drop-off they have not paid for. A paid one is cancelled by staff. */
export async function cancelOwnBag(customerId: string): Promise<Bag> {
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  const bag = openBagOf(snap, firstRoundId(c));
  if (!bag) throw new ServiceError("no_bag", "You have no bag drop-off to cancel.", 409);
  if (bag.status === "paid") throw new ServiceError("paid", "Your bag drop-off is paid. Please ask TASA staff at the desk.", 409);
  const changes = { status: "cancelled", cancelled_at: nowIso(), cancelled_by: c.email || c.name } as const;
  await patchBag(bag.row, changes);
  return { ...bag, ...changes };
}

export type BagAction =
  | { action: "approve"; slip_id: string }
  | { action: "reject"; slip_id: string; reason: string }
  | { action: "cash" }
  | { action: "received"; photo?: string }
  | { action: "photo"; photo: string }
  | { action: "returned" }
  | { action: "cancel" };

/** Checks a picture staff took of the bags and returns its bytes. */
const parseBagPhoto = (upload: string): Buffer =>
  parseJpegUpload(upload, MAX_SLIP_BYTES, {
    notJpeg: "The picture of the bags must be a JPEG image.",
    unreadable: "The picture of the bags could not be read. Please take it again.",
    tooLarge: "The picture of the bags is too large.",
  });

/**
 * Keeps a picture of the bags in the Slips tab and returns its id. It is filed under the
 * drop-off, not under the customer, so it never counts against the customer's own slips.
 */
async function savePhoto(bag: Bag, bytes: Buffer): Promise<string> {
  const photoId = newId("P");
  await insertSlip({ slip_id: photoId, customer_id: "", claim_id: bag.bag_id, created_at: nowIso(), bytes });
  return photoId;
}

/**
 * What staff do with a drop-off: approve or reject its slip, take cash for it, note when the
 * bags are left (with a picture of them, if they took one) and when they are given back, add or
 * change that picture while the bags are here, or cancel it. Paying gives it its number.
 */
export async function bagAction(bagId: string, input: BagAction, actor: string): Promise<Bag> {
  // A picture is checked before anything is read or written.
  const photo = (input.action === "received" || input.action === "photo") && input.photo ? parseBagPhoto(input.photo) : null;
  const snap = await loadSnapshot({ fresh: true });
  const bag = findBag(snap, bagId);
  const stage = bagStage(bag);
  const now = nowIso();
  let changes: Partial<Bag>;
  switch (input.action) {
    case "approve":
    case "reject":
      if (bag.status !== "waiting" || !input.slip_id || bag.slip_id !== input.slip_id) {
        throw new ServiceError("slip_changed", "This slip was replaced or decided a moment ago. Please look again.", 409);
      }
      changes =
        input.action === "approve"
          ? { status: "paid", method: "promptpay", reason: "", decided_by: actor, decided_at: now, ref_no: bag.ref_no || bagRef(bag.row) }
          : { status: "rejected", reason: input.reason.trim().slice(0, 300) || "The slip could not be accepted.", decided_by: actor, decided_at: now };
      break;
    case "cash":
      if (stage === "cancelled") throw new ServiceError("cancelled", "This drop-off was cancelled.", 409);
      if (bag.status === "paid") throw new ServiceError("paid", "This drop-off is paid already.", 409);
      changes = { status: "paid", method: "cash", reason: "", decided_by: actor, decided_at: now, ref_no: bag.ref_no || bagRef(bag.row) };
      break;
    case "received":
      if (bag.status !== "paid") throw new ServiceError("not_paid", "Take the payment first: the drop-off gets its number when it is paid.", 409);
      if (bag.dropped_at) throw new ServiceError("left", "These bags were noted as left already.", 409);
      changes = { dropped_at: now, dropped_by: actor, ...(photo ? { photo_id: await savePhoto(bag, photo) } : {}) };
      break;
    case "photo":
      if (stage === "cancelled" || stage === "returned") throw new ServiceError("closed", "This drop-off is finished already.", 409);
      if (stage !== "held") throw new ServiceError("not_left", "Take the picture when the bags are left with us.", 409);
      if (!photo) throw new ServiceError("invalid", "Take a picture of the bags first.", 400);
      changes = { photo_id: await savePhoto(bag, photo) };
      break;
    case "returned":
      if (stage !== "held") throw new ServiceError("not_left", "These bags were not noted as left with us.", 409);
      changes = { returned_at: now, returned_by: actor };
      break;
    case "cancel":
      if (stage === "cancelled" || stage === "returned") throw new ServiceError("closed", "This drop-off is finished already.", 409);
      changes = { status: "cancelled", cancelled_at: now, cancelled_by: actor };
      break;
  }
  await patchBag(bag.row, changes);
  return { ...bag, ...changes };
}

// ── photos folder ───────────────────────────────────────────────────────────

/** The customer's queue number and folder name on the day they checked in, if they have one. */
function folderNameOf(snap: Snapshot, c: Customer): { day: string; queueNo: number; name: string } | null {
  const day = c.arrived_at.slice(0, 10);
  const queueNo = day ? queueNoOf(snap.queue, c.id, day) : null;
  return day && queueNo !== null ? { day, queueNo, name: customerFolderName(queueNo, c.name) } : null;
}

/**
 * Makes the customer's photos folder in Google Drive once they are checked in:
 * "[queue number]-[name]" in that day's folder of the photos folder, shared by link, and keeps
 * its id on the customer for the photo email. Asked again, it gives the same folder. Nothing is
 * made before check-in or while no photos folder is set (null). The check-in never waits on it.
 */
export function makePhotoFolder(customerId: string): Promise<{ id: string; name: string; link: string } | null> {
  // Two presses on the same card close together share one making, so one folder is made.
  const going = folderMaking.get(customerId);
  if (going) return going;
  const making = makePhotoFolderNow(customerId).finally(() => folderMaking.delete(customerId));
  folderMaking.set(customerId, making);
  return making;
}

const folderMaking = new Map<string, Promise<{ id: string; name: string; link: string } | null>>();

async function makePhotoFolderNow(customerId: string): Promise<{ id: string; name: string; link: string } | null> {
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  const parent = snap.settings.drive_parent_folder_id.trim();
  const named = folderNameOf(snap, c);
  if (!parent || !named) return null;
  if (c.photo_folder_id) return { id: c.photo_folder_id, name: named.name, link: folderLink(c.photo_folder_id) };
  let made: { id: string; name: string; link: string };
  try {
    made = await makeCustomerFolder(parent, named.day, named.queueNo, c.name);
  } catch (error) {
    throw new ServiceError(
      "drive",
      `The photos folder for ${c.name} could not be made in Google Drive. Share the main photos folder with the site's Google account as Editor. (${error instanceof Error ? error.message : String(error)})`,
      502,
    );
  }
  await patchCustomer(c.id, { photo_folder_id: made.id });
  return made;
}

/**
 * The folder for the photo email: the one made at check-in, or else the folder in the photos
 * folder (or one of its day folders) whose name matches the customer's. `problem` says why
 * there is none when the photos folder is not set or cannot be read.
 */
export async function photoFolderOf(snap: Snapshot, c: Customer, fresh: boolean): Promise<{ folder: { name: string; link: string } | null; problem: string }> {
  if (c.photo_folder_id) return { folder: { name: folderNameOf(snap, c)?.name ?? c.name, link: folderLink(c.photo_folder_id) }, problem: "" };
  const parentId = snap.settings.drive_parent_folder_id.trim();
  if (!parentId) return { folder: null, problem: "No photos folder is set yet (drive_parent_folder_id in the Settings tab)." };
  try {
    // The day they came (or the day of their slot) picks that day's folder ("16-12-2026").
    const day = c.arrived_at.slice(0, 10) || (snap.claims.find((cl) => cl.customer_id === c.id && cl.status === "confirmed")?.date ?? "");
    const found = await findCustomerFolder(parentId, c.name, fresh, day);
    return { folder: found ? { name: found.name, link: found.link } : null, problem: "" };
  } catch (error) {
    console.error("drive lookup failed", error);
    return { folder: null, problem: "The photos folder could not be read. Check that it is shared with the service account." };
  }
}

// ── test accounts ───────────────────────────────────────────────────────────

/**
 * Marks a person as a test account, or takes the mark off: every session of theirs. A test
 * account goes through every screen, but the sales, the stock and the day's takings leave it out.
 */
export async function setTestAccount(customerId: string, on: boolean, actor: string): Promise<Customer> {
  const snap = await loadSnapshot({ fresh: true });
  const c = findCustomer(snap, customerId);
  const sessions = snap.customers.filter((x) => firstRoundId(x) === firstRoundId(c));
  await appendLog({ actor, customer_id: c.id, name: c.name, round: c.round, action: on ? "test_on" : "test_off", before: `test account: ${c.test === "yes" ? "yes" : "no"}; sessions ${sessions.map((x) => x.round).join(", ")}` });
  let mine = c;
  for (const x of sessions) {
    const after = await patchCustomer(x.id, { test: on ? "yes" : "" });
    if (x.id === c.id) mine = after;
  }
  return mine;
}
