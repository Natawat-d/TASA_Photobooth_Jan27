// Shapes the sheet's records for the pages. Pure: no reading or writing here.
// The student shapes are deliberately narrow, so nothing about other people can leak.

import { deriveStatus, liveClaimOf, noticeKind, slotStates } from "./booking";
import { bagStage, isOpenBag, type BagStage } from "./bags";
import { choiceImageUrl } from "./choices";
import { depositPaid, earlyBirdOf, type EarlyBird } from "./deposit";
import { orderPaymentOf, owedOf, type OrderPayment } from "./orderPay";
import { salesOf, stockLevels, testDaysOf, type DaySales, type StockLevel } from "./pos";
import { computeBalance, defaultOrder, type Balance } from "./pricing";
import { PRODUCT_NAME, amountToBook, includedPrintsFor, isFullPriceDay, paidAmountOf, pricesFor, productInfo, productsOnOffer, sessionProduct, shootMinutesLeft, type Product, type ProductInfo } from "./products";
import { firstRoundId, hasLaterRound, latestByEmail } from "./rounds";
import { reminderStatusOf } from "./reminders";
import { FINISHED, liveStations, parsePicks, placeOf, queueNoOf, routeFor } from "./stations";
import type { Snapshot } from "./store";
import { formatDay, formatTime, nowIso, slotStartMs, todayBangkok } from "./time";
import type { Bag, Choice, ChoiceKind, Claim, ClaimStatus, Customer, EmailStatus, Order, OrderSlipStatus, Place, QuickSale, ReminderStatus, Settings, Station, StationKind, Status, StockItem, StockMove } from "./types";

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
  product: Product;
  /** "Studio session" or "Outdoor session". */
  product_label: string;
  /**
   * The same, for showing beside the slot: empty when the team offers the studio session
   * only and this is one, so their pages read as they always did.
   */
  product_note: string;
  date: string;
  time: string;
  day_label: string;
  time_label: string;
  status: ClaimStatus;
  hold_until: string;
  reject_reason: string;
  slip_id: string;
  /** The reference number, e.g. "TS-482715". Empty until the booking is confirmed. */
  ref_no: string;
  /** The deposit is paid. False for a slot staff gave without one: then the whole price is paid at the booth. */
  deposit_paid: boolean;
  /**
   * What booking this slot costs, in baht: what was paid once a slip is in or it is paid; while
   * it is only held, what to pay now (the deposit, or the full price on a full-price day).
   */
  pay_amount: number;
  /** The slot is on a full-price day: booking it costs the session and the add-ons asked for, not the deposit. */
  full_price: boolean;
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

function toBooking(claim: Claim | null, settings: Settings, customer: Customer | null): Booking | null {
  if (!claim) return null;
  const paidOrSent = depositPaid(claim) || claim.status === "submitted";
  // The outcome belongs to the decision the booking still shows. Once a new slip is waiting
  // there is no email to speak of, so what happened to an earlier one is not passed on.
  const email_status = noticeKind(claim) ? emailStatusOf(claim.email_status) : "";
  const reminder_status = reminderStatusOf(claim.reminder_status);
  return {
    claim_id: claim.claim_id,
    product: claim.product,
    product_label: PRODUCT_NAME[claim.product],
    product_note: claim.product !== "studio" || settings.outdoor_open ? PRODUCT_NAME[claim.product] : "",
    date: claim.date,
    time: claim.time,
    day_label: formatDay(claim.date),
    time_label: formatTime(claim.time),
    status: claim.status,
    hold_until: claim.hold_until,
    reject_reason: claim.reject_reason,
    slip_id: claim.slip_id,
    ref_no: claim.status === "confirmed" ? claim.ref_no : "",
    deposit_paid: depositPaid(claim),
    pay_amount: paidOrSent ? paidAmountOf(settings, claim) : amountToBook(settings, claim, customer),
    full_price: isFullPriceDay(settings, claim.date),
    email_status,
    email_at: email_status ? (claim.email_at ?? "") : "",
    reminder_status,
    reminder_at: reminder_status ? (claim.reminder_at ?? "") : "",
  };
}

// ── the booth day: stations, queue numbers, props and poses ─────────────────

/** A prop or pose as the pages show it. `image` is the picture's address, "" when it has none. */
export type ChoiceView = { id: string; kind: ChoiceKind; name: string; active: boolean; image: string };

const toChoiceView = (c: Choice): ChoiceView => ({ id: c.id, kind: c.kind, name: c.name, active: c.active, image: choiceImageUrl(c) });

/** Whether there is anything for customers to choose. */
const hasChoices = (snap: Snapshot): boolean => snap.choices.some((c) => c.active);

/** A station as the staff pages show it. */
export type StationView = { id: string; name: string; kind: StationKind; product: Station["product"] };
const toStationView = (s: Station): StationView => ({ id: s.id, name: s.name, kind: s.kind, product: s.product });

type BoothFacts = {
  /** Their number on the day they checked in; null before that. */
  queue_no: number | null;
  /** What they chose, as choice ids. A choice that is no longer in the sheet is left out. */
  pick_ids: string[];
  /** The station they are at, or past the last one; null when they are not coming. */
  place: Place | null;
};

function boothFacts(snap: Snapshot, c: Customer, status: Status, live: Station[]): BoothFacts {
  const known = new Set(snap.choices.map((x) => x.id));
  return {
    queue_no: queueNoOf(snap.queue, c.id, c.arrived_at.slice(0, 10)),
    pick_ids: parsePicks(c.picks).filter((id) => known.has(id)),
    place: placeOf({ status, station: c.station, product: sessionProduct(c, liveClaimOf(snap.claims, c.id, Date.now())) }, live),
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
  | "round"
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
  /** The product of their booking, with its price and deposit; the studio session while they have none. */
  product: ProductInfo;
  /** What students can book now: the studio session, and the outdoor one when it is open. */
  products: ProductInfo[];
  early_bird: EarlyBird;
  /** The order staff saved at the booth and the money for it; null before they register. */
  payment: OrderPayment | null;
  /** Where they are while at the booth (checked in or shooting); null otherwise. */
  booth: BoothNow | null;
  /** Every round of theirs, first to latest, with its money. One entry for someone who came once. */
  rounds: RoundSummary[];
  /** Whether they may start another round now: the latest is done and settled. */
  can_start_round: boolean;
  /** Bag drop-off for this person; null before they register. */
  bag: MyBags | null;
  /** The most of each frame they may ask for: their own plus what is still free in stock. null: no limit. */
  frames_left: FrameLimits;
  /** The days from today on when booking a slot costs the full price, not the deposit, e.g. ["Thu 17 Dec"]. */
  full_price_days: string[];
  /** Every day a student can still book is a full-price day: say "pay to book", not "deposit". */
  only_full_price: boolean;
};

/** A bag drop-off as its owner sees it. */
export type MyBag = Pick<Bag, "bag_id" | "ref_no" | "bags" | "total" | "phone" | "reason" | "created_at" | "dropped_at" | "returned_at"> & { stage: BagStage };

export type MyBags = {
  /** Whether new drop-offs can be asked for, the price of one bag, and the note they agree to. */
  open: boolean;
  price: number;
  disclaimer: string;
  /** The number staff may call, filled in for them: the one they registered with. */
  phone: string;
  /** The drop-off in hand: not paid yet, paid, or bags held. */
  current: MyBag | null;
  /** Earlier drop-offs whose bags were given back, newest first. */
  returned: MyBag[];
  can_request: boolean;
};

const toMyBag = (b: Bag): MyBag => ({
  bag_id: b.bag_id,
  ref_no: b.status === "paid" ? b.ref_no : "",
  bags: b.bags,
  total: b.total,
  phone: b.phone,
  reason: b.status === "rejected" ? b.reason : "",
  created_at: b.created_at,
  dropped_at: b.dropped_at,
  returned_at: b.returned_at,
  stage: bagStage(b),
});

function myBags(snap: Snapshot, c: Customer): MyBags {
  const s = snap.settings;
  const theirs = (snap.bags ?? []).filter((b) => b.customer_id === firstRoundId(c)).reverse();
  const current = theirs.find(isOpenBag) ?? null;
  return {
    open: s.bag_open,
    price: s.bag_price,
    disclaimer: s.bag_disclaimer,
    phone: c.whatsapp,
    current: current && toMyBag(current),
    returned: theirs.filter((b) => bagStage(b) === "returned").map(toMyBag),
    can_request: s.bag_open && !current,
  };
}

export type RoundSummary = { round: number; status: Status; due: number; paid: number; owed: number; saved: boolean };

/** Where someone is at the booth, for their own page. */
export type BoothNow = {
  queue_no: number | null;
  /** The station they are at, and the one after it ("" when it is the last). */
  station: string;
  next: string;
  shooting: boolean;
  /** About how many minutes of their shoot are left; null when not shooting. */
  minutes_left: number | null;
};

function boothNow(snap: Snapshot, c: Customer, status: Status, product: Product, nowMs: number): BoothNow | null {
  if (status !== "arrived" && status !== "shooting") return null;
  const live = routeFor(liveStations(snap.stations), product);
  const facts = boothFacts(snap, c, status, liveStations(snap.stations));
  const at = facts.place ? live.findIndex((s) => s.id === facts.place!.id) : -1;
  const shooting = status === "shooting";
  return {
    queue_no: facts.queue_no,
    station: facts.place?.name ?? "",
    next: at >= 0 ? (live[at + 1]?.name ?? "") : "",
    shooting,
    minutes_left: shooting ? shootMinutesLeft(snap.settings, product, c.started_at, nowMs) : null,
  };
}

/** The customer a sign-in belongs to: their latest round, when they came more than once. */
export function findByEmail(snap: Snapshot, email: string): Customer | null {
  return latestByEmail(snap.customers, email);
}

/** Whether every day a student can still book (open slots not started, not a test day) is a full-price day, and there is one. */
export function onlyFullPriceAhead(snap: Snapshot, nowMs: number): boolean {
  const test = testDaysOf(snap.settings);
  const days = new Set(snap.slots.filter((x) => x.open && !test.has(x.date) && slotStartMs(x.date, x.time) > nowMs).map((x) => x.date));
  return days.size > 0 && [...days].every((d) => isFullPriceDay(snap.settings, d));
}

export function myView(snap: Snapshot, email: string, nowMs: number): MyView {
  const c = findByEmail(snap, email);
  const start = {
    now: nowIso(nowMs),
    signed_in_as: email.trim().toLowerCase(),
    settings: publicSettings(snap.settings),
    products: productsOnOffer(snap.settings),
    frames_left: frameLimits(snap, c ?? null, nowMs),
    full_price_days: [...new Set(snap.slots.map((x) => x.date))]
      .filter((d) => d >= todayBangkok(nowMs) && isFullPriceDay(snap.settings, d))
      .sort()
      .map(formatDay),
    only_full_price: onlyFullPriceAhead(snap, nowMs),
  };
  if (!c) return { ...start, product: productInfo(snap.settings, "studio"), customer: null, status: null, booking: null, estimate: null, early_bird: earlyBirdOf(snap.settings, null, nowMs), payment: null, booth: null, rounds: [], can_start_round: false, bag: null };
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  const product = sessionProduct(c, claim);
  const base = { ...start, product: productInfo(snap.settings, product) };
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
      round: c.round,
    },
    status: deriveStatus(c, claim, nowMs),
    booking: forStudent(toBooking(claim, snap.settings, c)),
    // Once staff save an order at the booth, that order; before, what they asked for.
    estimate: computeBalance(pricesFor(snap.settings, product, claim), savedOrder(snap.settings, c, product, earlyBirdOf(snap.settings, claim, nowMs).state === "yes"), depositPaid(claim)),
    early_bird: earlyBirdOf(snap.settings, claim, nowMs),
    payment: orderPaymentOf(c),
    booth: boothNow(snap, c, deriveStatus(c, claim, nowMs), product, nowMs),
    rounds: snap.customers
      .filter((x) => firstRoundId(x) === firstRoundId(c))
      .sort((a, b) => a.round - b.round)
      .map((x) => {
        const money = orderPaymentOf(x);
        return { round: x.round, status: deriveStatus(x, liveClaimOf(snap.claims, x.id, nowMs), nowMs), due: money.due, paid: money.paid, owed: money.owed, saved: money.saved };
      }),
    can_start_round: Boolean(c.done_at) && !c.cancelled_at && Boolean(c.order_saved_at) && owedOf(c) === 0 && c.pay_status !== "waiting",
    bag: myBags(snap, c),
  };
}

export type SlotChoice = { time: string; label: string; state: "free" | "taken" | "mine" | "closed" };
/** `full_price`: booking a slot on this day costs the full price (session and add-ons), not the deposit. */
export type SlotDay = { date: string; label: string; slots: SlotChoice[]; full_price: boolean };
/** One product a student can book, with what it costs and its own days and times. */
export type SlotProduct = ProductInfo & { days: SlotDay[] };
export type SlotsView = { products: SlotProduct[] };

/**
 * The booking grid for a student: for each product on offer, which slots are free. Never who
 * holds the others. A day whose slots are all closed (a staff rehearsal day, say) is left out
 * unless the student holds one of them, and so is a product with no slot left to show.
 */
export function slotsView(snap: Snapshot, customerId: string | null, nowMs: number): SlotsView {
  const states = slotStates(snap.slots, snap.claims, nowMs);
  const products: SlotProduct[] = [];
  // A test account sees only the test days, their staff-only slots as open; nobody else sees them.
  const testDays = testDaysOf(snap.settings);
  const tester = Boolean(customerId) && snap.customers.find((c) => c.id === customerId)?.test === "yes";
  for (const info of productsOnOffer(snap.settings)) {
    const days = new Map<string, SlotChoice[]>();
    for (const s of states) {
      if (s.product !== info.id || slotStartMs(s.date, s.time) <= nowMs) continue; // another product, or already started
      if (testDays.has(s.date) !== tester) continue;
      let state: SlotChoice["state"];
      if (s.claim) state = customerId && s.claim.customer_id === customerId ? "mine" : "taken";
      else state = s.open || tester ? "free" : "closed";
      const list = days.get(s.date) ?? [];
      list.push({ time: s.time, label: formatTime(s.time), state });
      days.set(s.date, list);
    }
    for (const [date, list] of days) if (list.every((x) => x.state === "closed")) days.delete(date);
    if (days.size === 0) continue;
    products.push({
      ...info,
      days: [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, slots]) => ({ date, label: formatDay(date), slots: slots.sort((a, b) => a.time.localeCompare(b.time)), full_price: isFullPriceDay(snap.settings, date) })),
    });
  }
  return { products };
}

export type PassView = {
  event_name: string;
  name: string;
  status: Status;
  booking: Pick<Booking, "product" | "product_label" | "product_note" | "date" | "time" | "day_label" | "time_label" | "ref_no"> | null;
  late_minutes: number;
  /** Their queue number once they have checked in. */
  queue_no: number | null;
  /** The stations of the day in order, by name only. */
  stations: { name: string; kind: StationKind }[];
  /**
   * Which of them they are at: a place in `stations`, its length once they are past the last
   * one, or null when they are not coming.
   */
  at: number | null;
  /** The props and poses they chose, and whether they have chosen at all ("none" counts). */
  picks: string[];
  picked: boolean;
  /** Whether they may choose on this page now: confirmed or checked in, and the shoot not started. */
  can_pick: boolean;
  /** What is on offer, plus anything they already chose that has since been hidden. */
  choices: ChoiceView[];
  /** Whether the booth has anything to choose at all. */
  has_choices: boolean;
  photos_sent: boolean;
  /** Whether the live queue board is on, so the page can link to it. */
  board_open: boolean;
  /** What is still owed for the order staff saved, and where their slip for it stands. */
  owed: number;
  order_slip: OrderSlipStatus;
  /** Which visit this pass is for: 1, or 2 and up when they came again. */
  round: number;
  /** The pass of their latest round, when this one is an earlier round; null otherwise. */
  newer_pass: string | null;
  /** About how many minutes of their shoot are left, while they are at the camera. */
  minutes_left: number | null;
  /** What the pass needs to show the PromptPay QR for what is owed. Public, as on the home page. */
  promptpay: { promptpay_qr_image: string; promptpay_account_name: string; contact: string };
  /** What their latest order slip was for, and why it was not accepted (empty otherwise). */
  slip_amount: number;
  slip_reason: string;
  /** The deposit still to pay for a slot they hold (0 when none is held). */
  deposit_due: number;
  /** Why their last deposit slip was not accepted, while the slot is still held for them. */
  deposit_reason: string;
};

/** What the QR pass shows. Reached by a secret code, so it carries no contact details. */
export function passView(snap: Snapshot, code: string, nowMs: number): PassView | null {
  if (!code) return null;
  const c = snap.customers.find((x) => x.pass_code === code);
  if (!c) return null;
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  const b = toBooking(claim, snap.settings, c);
  const status = deriveStatus(c, claim, nowMs);
  // Their own path: an outdoor session walks to its own camera.
  const live = routeFor(liveStations(snap.stations), sessionProduct(c, claim));
  const facts = boothFacts(snap, c, status, liveStations(snap.stations));
  const offered = hasChoices(snap);
  return {
    event_name: snap.settings.event_name,
    name: c.name,
    status,
    booking: b ? { product: b.product, product_label: b.product_label, product_note: b.product_note, date: b.date, time: b.time, day_label: b.day_label, time_label: b.time_label, ref_no: b.ref_no } : null,
    late_minutes: snap.settings.late_minutes,
    queue_no: facts.queue_no,
    stations: live.map((s) => ({ name: s.name, kind: s.kind })),
    at: !facts.place ? null : facts.place.id === FINISHED ? live.length : live.findIndex((s) => s.id === facts.place!.id),
    picks: facts.pick_ids,
    picked: Boolean(c.picked_at),
    can_pick: offered && (status === "confirmed" || status === "arrived"),
    choices: snap.choices.filter((x) => x.active || facts.pick_ids.includes(x.id)).map(toChoiceView),
    has_choices: offered,
    photos_sent: Boolean(c.photo_email_sent_at),
    board_open: snap.settings.board_open,
    owed: owedOf(c),
    order_slip: c.pay_status,
    round: c.round,
    newer_pass: hasLaterRound(snap.customers, c) ? (latestByEmail(snap.customers, c.email)?.pass_code ?? null) : null,
    minutes_left: status === "shooting" ? shootMinutesLeft(snap.settings, sessionProduct(c, claim), c.started_at, nowMs) : null,
    promptpay: { promptpay_qr_image: snap.settings.promptpay_qr_image, promptpay_account_name: snap.settings.promptpay_account_name, contact: snap.settings.contact },
    slip_amount: c.pay_status ? c.pay_amount : 0,
    slip_reason: c.pay_status === "rejected" ? c.pay_reason : "",
    deposit_due: claim?.status === "held" ? amountToBook(snap.settings, claim, c) : 0,
    deposit_reason: claim?.status === "held" ? claim.reject_reason : "",
  };
}

// ── staff ───────────────────────────────────────────────────────────────────

export type StaffCustomer = Omit<Customer, "row"> &
  BoothFacts & {
    status: Status;
    booking: Booking | null;
    /** Their deposit was sent by the Early Bird cut-off and has been accepted. */
    early_bird: boolean;
    order: Order;
    /** What their order starts with: the add-ons they asked for when registering, and the free prints (Early Bird's). */
    asked: Order;
    balance: Balance;
    /** A later round of this person exists, so this one cannot start another. */
    has_next_round: boolean;
  };

export type StaffSlot = {
  product: Product;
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
  /** Every prop and pose, hidden ones too. */
  choices: ChoiceView[];
  /** The stations in use, in order: check-in first. */
  stations: StationView[];
  /** Stations the team removed, which can be brought back. */
  stations_removed: StationView[];
  /** The POS: quick sales (newest first), stock left, and the sales of each booth day, today and all days (""). */
  pos: {
    sales: QuickSale[];
    stock: StockLevel[];
    moves: Omit<StockMove, "row">[];
    /** What the people booked from today on, not checked in yet, will take; and the stock left after them. */
    reserved: { days: ReservedDay[]; no_slot: ReservedDay; total: ReservedDay; after: { item: StockItem; label: string; left: number }[] }; days: Record<string, DaySales>; test_days: string[]; test_sales: Record<string, DaySales> };
  /** Bag drop-offs, newest first, and how many have a slip waiting to be checked. */
  bags: StaffBag[];
  bags_waiting: number;
};

/** A bag drop-off on the staff Bags tab. */
export type StaffBag = Omit<Bag, "row"> & { stage: BagStage; test: boolean };

/**
 * The order before anything is saved at the booth: what they asked for, with the free prints:
 * an Early Bird's (the `early_bird_prints` setting), or else the prints their session includes.
 */
function startingOrder(settings: Settings, c: Customer, product: Product, earlyBird: boolean): Order {
  const free = earlyBird ? settings.early_bird_prints : includedPrintsFor(settings, product);
  return defaultOrder({ included_prints: free }, c);
}

export function savedOrder(settings: Settings, c: Customer, product: Product = "studio", earlyBird = false): Order {
  if (!c.order_saved_at) return startingOrder(settings, c, product, earlyBird);
  return {
    all_prints: c.o_all_prints,
    free_prints: c.o_free_prints,
    luxury_frames: c.o_luxury_frames,
    minimal_frames: c.o_minimal_frames,
    extra_time: c.o_extra_time,
    external_print: c.o_external_print,
  };
}

export function staffCustomer(snap: Snapshot, c: Customer, nowMs: number, live: Station[] = liveStations(snap.stations)): StaffCustomer {
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  const earlyBird = earlyBirdOf(snap.settings, claim, nowMs).state === "yes";
  const order = savedOrder(snap.settings, c, sessionProduct(c, claim), earlyBird);
  const asked = startingOrder(snap.settings, c, sessionProduct(c, claim), earlyBird);
  const { row: _row, ...fields } = c;
  const status = deriveStatus(c, claim, nowMs);
  return {
    ...fields,
    ...boothFacts(snap, c, status, live),
    status,
    booking: toBooking(claim, snap.settings, c),
    early_bird: earlyBird,
    has_next_round: hasLaterRound(snap.customers, c),
    order,
    asked,
    balance: computeBalance(pricesFor(snap.settings, sessionProduct(c, claim), claim), order, depositPaid(claim)),
  };
}

export function staffView(snap: Snapshot, nowMs: number): StaffView {
  const slots = slotStates(snap.slots, snap.claims, nowMs).map((s) => ({
    product: s.product,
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
  }))
    // In time order whatever the order of the Slots tab rows (a slot added later goes at the bottom).
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const live = liveStations(snap.stations);
  const inUse = new Set(live.map((s) => s.id));
  return {
    now: nowIso(nowMs),
    settings: snap.settings,
    customers: snap.customers.map((c) => staffCustomer(snap, c, nowMs, live)),
    slots,
    slips_waiting: slots.filter((s) => s.state === "submitted").length + snap.customers.filter((c) => c.pay_status === "waiting").length,
    choices: snap.choices.map(toChoiceView),
    stations: live.map(toStationView),
    // A second check-out someone typed into the sheet is not in use either, but it is not
    // "removed": only the ones switched off can be brought back.
    stations_removed: snap.stations.filter((s) => !s.active && !inUse.has(s.id)).map(toStationView),
    pos: posView(snap, nowMs),
    bags: bagsView(snap),
    bags_waiting: (snap.bags ?? []).filter((b) => b.status === "waiting").length,
  };
}

function bagsView(snap: Snapshot): StaffBag[] {
  const testers = new Set(snap.customers.filter((c) => c.test === "yes").map((c) => c.id));
  return [...(snap.bags ?? [])].reverse().map(({ row: _row, ...b }) => ({ ...b, stage: bagStage(b), test: testers.has(b.customer_id) }));
}

/** One booth day's reservations: sessions, sheets of paper (all prints, external ones too), free prints and frames. */
export type ReservedDay = { date: string; sessions: number; prints: number; free_prints: number; minimal_frames: number; luxury_frames: number };

/**
 * Whether someone still counts toward the stock, and with what: the order they would start with
 * at check-in (the one saved before they come, or what they asked for plus their free prints),
 * and the day booked ("" when they have no slot yet: they can still come without one). null for
 * someone checked in (their order is stock used), withdrawn, a test account, or booked on a day
 * gone by (whoever did not come is not coming) or on a rehearsal day.
 */
function reservedOrderOf(snap: Snapshot, c: Customer, nowMs: number, today: string, testDays: Set<string>): { date: string; order: Order } | null {
  if (!c.id || c.arrived_at || c.cancelled_at || c.test === "yes") return null;
  const claim = liveClaimOf(snap.claims, c.id, nowMs);
  const booked = claim && (claim.status === "confirmed" || claim.status === "submitted") ? claim : null;
  if (booked && (booked.date < today || testDays.has(booked.date))) return null;
  const order = savedOrder(snap.settings, c, sessionProduct(c, claim), earlyBirdOf(snap.settings, claim, nowMs).state === "yes");
  return { date: booked?.date ?? "", order };
}

/**
 * What everyone still to come will take: each booth day from today on (people booked that day,
 * confirmed or their deposit slip waiting), and the people with no slot yet; and the stock left
 * after all of them.
 */
function reservedView(snap: Snapshot, nowMs: number, testDays: Set<string>, stock: StockLevel[]): StaffView["pos"]["reserved"] {
  const today = todayBangkok(nowMs);
  const empty = (date: string): ReservedDay => ({ date, sessions: 0, prints: 0, free_prints: 0, minimal_frames: 0, luxury_frames: 0 });
  const byDay = new Map<string, ReservedDay>();
  const noSlot = empty("");
  const total = empty("");
  for (const c of snap.customers) {
    const counted = reservedOrderOf(snap, c, nowMs, today, testDays);
    if (!counted) continue;
    const o = counted.order;
    let day = noSlot;
    if (counted.date) {
      day = byDay.get(counted.date) ?? empty(counted.date);
      byDay.set(counted.date, day);
    }
    for (const r of [day, total]) {
      r.sessions++;
      r.prints += o.all_prints + o.external_print;
      r.free_prints += o.free_prints;
      r.minimal_frames += o.minimal_frames;
      r.luxury_frames += o.luxury_frames;
    }
  }
  const need: Record<StockItem, number> = { minimal_frame: total.minimal_frames, luxury_frame: total.luxury_frames, paper: total.prints };
  return {
    days: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    no_slot: noSlot,
    total,
    after: stock.map((s) => ({ item: s.item, label: s.label, left: s.left - need[s.item] })),
  };
}

/** The most of each frame a customer may ask for on the site. null: no limit. */
export type FrameLimits = { minimal_frames: number | null; luxury_frames: number | null };

/**
 * A frame closes when it runs out: what is left in stock after everyone still to come. A customer
 * may keep what they already count for and take what is still free. A frame nobody ever entered
 * in the Stock tab is not limited, and neither is someone whose order was saved by staff (what
 * they ask for then changes nothing).
 */
export function frameLimits(snap: Snapshot, c: Customer | null, nowMs: number): FrameLimits {
  if (c?.order_saved_at) return { minimal_frames: null, luxury_frames: null };
  const testDays = testDaysOf(snap.settings);
  const stock = stockLevels(snap.customers, snap.sales ?? [], snap.stockMoves ?? [], testDays);
  const { after } = reservedView(snap, nowMs, testDays, stock);
  const own = c ? reservedOrderOf(snap, c, nowMs, todayBangkok(nowMs), testDays)?.order : undefined;
  const limit = (item: StockItem, mine: number) => {
    if (!(snap.stockMoves ?? []).some((m) => m.item === item)) return null;
    return Math.max(0, mine + (after.find((a) => a.item === item)?.left ?? 0));
  };
  return { minimal_frames: limit("minimal_frame", own?.minimal_frames ?? 0), luxury_frames: limit("luxury_frame", own?.luxury_frames ?? 0) };
}

/** The POS for staff: quick sales newest first, stock left, and the sales of each day that matters. */
function posView(snap: Snapshot, nowMs: number): StaffView["pos"] {
  const sales = snap.sales ?? [];
  const testDays = testDaysOf(snap.settings);
  const stock = stockLevels(snap.customers, sales, snap.stockMoves ?? [], testDays);
  // Rehearsal days are not sales days: they get no tab.
  const days = new Set([...snap.slots.map((s) => s.date), todayBangkok(nowMs), ""].filter((d) => !testDays.has(d)));
  return {
    sales: [...sales].reverse().slice(0, 200),
    stock,
    reserved: reservedView(snap, nowMs, testDays, stock),
    // Every line typed into the Stock tab, newest first: what came in, what was taken off, and why.
    moves: [...(snap.stockMoves ?? [])].reverse().map(({ row: _row, ...m }) => m),
    test_days: [...testDays].sort(),
    // Each test day on its own, test accounts included: what the rehearsal sold, for the Tests page.
    test_sales: Object.fromEntries([...testDays].map((d) => [d, salesOf(d, snap.customers, snap.claims, sales, snap.settings, nowMs, { includeTests: true, bags: snap.bags })])),
    days: Object.fromEntries([...days].map((d) => [d, salesOf(d, snap.customers, snap.claims, sales, snap.settings, nowMs, { bags: snap.bags })])),
  };
}
