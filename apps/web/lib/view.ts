// Shapes the sheet's records for the pages. Pure: no reading or writing here.
// The student shapes are deliberately narrow, so nothing about other people can leak.

import { deriveStatus, liveClaimOf, noticeKind, slotStates } from "./booking";
import { computeBalance, defaultOrder, type Balance } from "./pricing";
import { reminderStatusOf } from "./reminders";
import type { Snapshot } from "./store";
import { formatDay, formatTime, nowIso, parseIsoMs, slotStartMs } from "./time";
import type { Claim, ClaimStatus, Customer, EmailStatus, Order, ReminderStatus, Settings, Status } from "./types";

const PUBLIC_KEYS = [
  "event_name",
  "registration_open",
  "package_price",
  "package_description",
  "deposit_amount",
  "included_prints",
  "price_minimal_frame",
  "price_luxury_frame",
  "price_extra_print",
  "hold_minutes",
  "reject_hold_hours",
  "late_minutes",
  "promptpay_account_name",
  "promptpay_qr_image",
  "contact",
] as const satisfies readonly (keyof Settings)[];

export type PublicSettings = Pick<Settings, (typeof PUBLIC_KEYS)[number]>;

export function publicSettings(settings: Settings): PublicSettings {
  const out: Record<string, unknown> = {};
  for (const key of PUBLIC_KEYS) out[key] = settings[key];
  return out as PublicSettings;
}

export type Booking = {
  claim_id: string;
  date: string;
  time: string;
  day_label: string;
  time_label: string;
  status: ClaimStatus;
  hold_until: string;
  reject_reason: string;
  slip_id: string;
  /** How the email about the decision this booking shows went. Empty when there is none. */
  email_status: EmailStatus;
  email_at: string;
  /** How the reminder shortly before the slot went. Empty when none has been tried. */
  reminder_status: ReminderStatus;
  reminder_at: string;
};

const EMAIL_STATUSES: readonly string[] = ["sent", "failed", "test"];

/** People type into the sheet: anything but the three known words counts as no outcome. */
function emailStatusOf(raw: string | undefined): EmailStatus {
  const value = (raw ?? "").trim().toLowerCase();
  return EMAIL_STATUSES.includes(value) ? (value as EmailStatus) : "";
}

function toBooking(claim: Claim | null): Booking | null {
  if (!claim) return null;
  // The outcome belongs to the decision the booking still shows. Once a new slip is waiting
  // there is no email to speak of, so what happened to an earlier one is not passed on.
  const email_status = noticeKind(claim) ? emailStatusOf(claim.email_status) : "";
  const reminder_status = reminderStatusOf(claim.reminder_status);
  return {
    claim_id: claim.claim_id,
    date: claim.date,
    time: claim.time,
    day_label: formatDay(claim.date),
    time_label: formatTime(claim.time),
    status: claim.status,
    hold_until: claim.hold_until,
    reject_reason: claim.reject_reason,
    slip_id: claim.slip_id,
    email_status,
    email_at: email_status ? (claim.email_at ?? "") : "",
    reminder_status,
    reminder_at: reminder_status ? (claim.reminder_at ?? "") : "",
  };
}

// ── student ─────────────────────────────────────────────────────────────────

/** How the reminder went is for staff: the student's own view is given it blank. */
function forStudent(booking: Booking | null): Booking | null {
  return booking && { ...booking, reminder_status: "", reminder_at: "" };
}

export type MyCustomer = Pick<
  Customer,
  | "id"
  | "email"
  | "name"
  | "student_id"
  | "program"
  | "photo_email"
  | "whatsapp"
  | "minimal_frames"
  | "luxury_frames"
  | "extra_prints"
  | "notes"
  | "pass_code"
>;

export type MyView = {
  now: string;
  signed_in_as: string;
  settings: PublicSettings;
  customer: MyCustomer | null;
  status: Status | null;
  booking: Booking | null;
  /** What the add-ons asked for come to, and what is left to pay at the booth. */
  estimate: Balance | null;
};

export function findByEmail(snap: Snapshot, email: string): Customer | null {
  const wanted = email.trim().toLowerCase();
  if (!wanted) return null;
  return snap.customers.find((c) => c.email === wanted) ?? null;
}

export function myView(snap: Snapshot, email: string, nowMs: number): MyView {
  const base = { now: nowIso(nowMs), signed_in_as: email.trim().toLowerCase(), settings: publicSettings(snap.settings) };
  const c = findByEmail(snap, email);
  if (!c) return { ...base, customer: null, status: null, booking: null, estimate: null };
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  return {
    ...base,
    customer: {
      id: c.id,
      email: c.email,
      name: c.name,
      student_id: c.student_id,
      program: c.program,
      photo_email: c.photo_email,
      whatsapp: c.whatsapp,
      minimal_frames: c.minimal_frames,
      luxury_frames: c.luxury_frames,
      extra_prints: c.extra_prints,
      notes: c.notes,
      pass_code: c.pass_code,
    },
    status: deriveStatus(c, claim, nowMs),
    booking: forStudent(toBooking(claim)),
    estimate: computeBalance(snap.settings, defaultOrder(snap.settings, c), claim?.status === "confirmed"),
  };
}

export type SlotChoice = { time: string; label: string; state: "free" | "taken" | "mine" | "closed" };
export type SlotsView = { days: { date: string; label: string; slots: SlotChoice[] }[] };

/** The booking grid for a student: which slots are free. Never who holds the others. */
export function slotsView(snap: Snapshot, customerId: string | null, nowMs: number): SlotsView {
  const days = new Map<string, SlotChoice[]>();
  for (const s of slotStates(snap.slots, snap.claims, nowMs)) {
    if (slotStartMs(s.date, s.time) <= nowMs) continue; // already started
    let state: SlotChoice["state"];
    if (s.claim) state = customerId && s.claim.customer_id === customerId ? "mine" : "taken";
    else state = s.open ? "free" : "closed";
    const list = days.get(s.date) ?? [];
    list.push({ time: s.time, label: formatTime(s.time), state });
    days.set(s.date, list);
  }
  return {
    days: [...days.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, slots]) => ({ date, label: formatDay(date), slots: slots.sort((a, b) => a.time.localeCompare(b.time)) })),
  };
}

export type PassView = {
  event_name: string;
  name: string;
  status: Status;
  booking: Pick<Booking, "date" | "time" | "day_label" | "time_label"> | null;
  late_minutes: number;
};

/** What the QR pass shows. Reached by a secret code, so it carries no contact details. */
export function passView(snap: Snapshot, code: string, nowMs: number): PassView | null {
  if (!code) return null;
  const c = snap.customers.find((x) => x.pass_code === code);
  if (!c) return null;
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  const b = toBooking(claim);
  return {
    event_name: snap.settings.event_name,
    name: c.name,
    status: deriveStatus(c, claim, nowMs),
    booking: b ? { date: b.date, time: b.time, day_label: b.day_label, time_label: b.time_label } : null,
    late_minutes: snap.settings.late_minutes,
  };
}

// ── staff ───────────────────────────────────────────────────────────────────

export type StaffCustomer = Omit<Customer, "row"> & {
  status: Status;
  booking: Booking | null;
  early_bird: boolean;
  order: Order;
  balance: Balance;
};

export type StaffSlot = {
  date: string;
  time: string;
  day_label: string;
  time_label: string;
  open: boolean;
  past: boolean;
  state: "free" | "held" | "submitted" | "confirmed";
  claim_id: string;
  customer_id: string;
  customer_name: string;
  hold_until: string;
};

export type StaffView = {
  now: string;
  settings: Settings;
  customers: StaffCustomer[];
  slots: StaffSlot[];
  slips_waiting: number;
};

export function savedOrder(settings: Settings, c: Customer): Order {
  if (!c.order_saved_at) return defaultOrder(settings, c);
  return {
    all_prints: c.o_all_prints,
    free_prints: c.o_free_prints,
    luxury_frames: c.o_luxury_frames,
    minimal_frames: c.o_minimal_frames,
    extra_time: c.o_extra_time,
    external_print: c.o_external_print,
  };
}

export function staffCustomer(snap: Snapshot, c: Customer, nowMs: number): StaffCustomer {
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  const cutoff = parseIsoMs(snap.settings.early_bird_cutoff);
  const created = parseIsoMs(c.created_at);
  const order = savedOrder(snap.settings, c);
  const { row: _row, ...fields } = c;
  return {
    ...fields,
    status: deriveStatus(c, claim, nowMs),
    booking: toBooking(claim),
    early_bird: Number.isFinite(cutoff) && Number.isFinite(created) && created <= cutoff,
    order,
    balance: computeBalance(snap.settings, order, claim?.status === "confirmed"),
  };
}

export function staffView(snap: Snapshot, nowMs: number): StaffView {
  const slots = slotStates(snap.slots, snap.claims, nowMs).map((s) => ({
    date: s.date,
    time: s.time,
    day_label: formatDay(s.date),
    time_label: formatTime(s.time),
    open: s.open,
    past: slotStartMs(s.date, s.time) <= nowMs,
    state: s.state,
    claim_id: s.claim?.claim_id ?? "",
    customer_id: s.claim?.customer_id ?? "",
    customer_name: s.claim?.customer_name ?? "",
    hold_until: s.claim?.hold_until ?? "",
  }));
  return {
    now: nowIso(nowMs),
    settings: snap.settings,
    customers: snap.customers.map((c) => staffCustomer(snap, c, nowMs)),
    slots,
    slips_waiting: slots.filter((s) => s.state === "submitted").length,
  };
}
