import type { Product } from "./products";

export type ClaimStatus = "held" | "submitted" | "confirmed" | "lost" | "released" | "cancelled";

/** Where a customer is in the journey. Worked out from the sheet, never stored. */
export type Status =
  | "registered"
  | "slot_held"
  | "slip_submitted"
  | "slip_rejected"
  | "confirmed"
  | "arrived"
  | "shooting"
  | "done"
  | "no_show"
  | "cancelled";

/**
 * How the email about a staff decision went: "sent", "failed", or "test" when the site is in
 * email test mode and nothing was sent. Empty when no email has been tried for the decision.
 */
export type EmailStatus = "" | "sent" | "failed" | "test";

/**
 * How the reminder email for a booking went. "sending" is written just before the email
 * leaves, so that two servers looking at the same moment do not both send it.
 */
export type ReminderStatus = "" | "sending" | "sent" | "failed" | "test";

/** One row of the Bookings tab: one attempt to hold one slot. */
export type Claim = {
  row: number; // 1-based row in the sheet at the time it was read
  claim_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  /** Which product the slot belongs to. A blank cell in the sheet is the studio session. */
  product: Product;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  status: ClaimStatus;
  claimed_at: string;
  hold_until: string;
  slip_id: string;
  reject_reason: string;
  decided_by: string;
  decided_at: string;
  created_by: string;
  updated_at: string;
  // The next two are missing only on a booking that has just been made and not yet read back.
  // A row read from the sheet always has both, empty until an email is tried.
  email_status: EmailStatus;
  email_at: string; // when that email was tried, Bangkok time
  // The reminder sent shortly before the slot. Free text in the sheet: see `reminderStatusOf`.
  reminder_status: string;
  reminder_at: string; // when the reminder was last tried, Bangkok time
  /** The reference number, "TS-" and six digits, given when the deposit is accepted. See `lib/deposit.ts`. */
  ref_no: string;
  /** When the deposit that stands was sent in. Early Bird goes by this. Empty while there is none. */
  deposit_at: string;
  /**
   * What was paid to book, in baht, kept from when the slip was sent or staff marked it paid: the
   * deposit, or the full price on a full-price day. Blank on bookings from before: the deposit setting.
   */
  deposit_amount: string;
};

/** One row of the Customers tab. */
export type Customer = {
  row: number;
  id: string;
  created_at: string;
  email: string; // sign-in email, lower case; empty for a walk-in
  name: string;
  student_id: string;
  program: string;
  photo_email: string;
  whatsapp: string;
  minimal_frames: number;
  luxury_frames: number;
  extra_prints: number;
  notes: string;
  consent_at: string;
  source: string; // "web" | "walk-in"
  pass_code: string;
  arrived_at: string;
  started_at: string;
  done_at: string;
  no_show_at: string;
  cancelled_at: string;
  order_saved_at: string;
  o_all_prints: number;
  o_free_prints: number;
  o_luxury_frames: number;
  o_minimal_frames: number;
  o_extra_time: number;
  o_external_print: number;
  o_note: string;
  balance_due: number;
  balance_paid: number;
  paid_at: string;
  photo_email_sent_at: string;
  photo_email_sent_by: string;
  updated_at: string;
  /** The props and poses chosen for the shoot: choice ids, comma-separated. */
  picks: string;
  /** When the choice was last saved. Empty until it has been made (it may be "nothing"). */
  picked_at: string;
  /** The station staff last moved them to: a station id, "finished", or empty. See `placeOf`. */
  station: string;
  station_at: string;
  /**
   * The rest of the order paid by PromptPay: the latest slip the customer sent for it, the
   * amount it should show (what they owed when they sent it), and what staff decided.
   */
  pay_slip_id: string;
  pay_amount: number;
  pay_status: OrderSlipStatus;
  pay_sent_at: string;
  pay_reason: string;
  pay_decided_by: string;
  pay_decided_at: string;
  /** Every approved slip for the order, added up. Kept apart from `balance_paid`, which staff type. */
  paid_transfer: number;
  /**
   * Which visit this row is: 1 for the first (also when the cell is empty), 2 and up for each
   * next round staff started. Every round is a row of its own, with its own queue number,
   * order and payment.
   */
  round: number;
  /** For a second round or later: the id of the person's first row. Empty on a first round. */
  round_of: string;
  /** "yes" for a test account: it goes through every screen but is left out of sales, stock and takings. */
  test: string;
  /**
   * The kind of session chosen when it was started (studio or outdoor), for a session that has
   * no slot: its price, camera and pass go by it. A booked slot's own kind wins. "" on a first
   * session, which goes by its slot (or is a studio session).
   */
  product: "" | "studio" | "outdoor";
  /** The Google Drive folder made for this session's photos at check-in ("05-Arun Wattana"), or "". */
  photo_folder_id: string;
};

/** Where the latest slip for the rest of the order stands. Empty until one is sent. */
export type OrderSlipStatus = "" | "waiting" | "approved" | "rejected";

/** A prop or a pose the team offers. One row of the Choices tab, without its picture. */
export type ChoiceKind = "prop" | "pose";
export type Choice = {
  row: number;
  id: string;
  kind: ChoiceKind;
  name: string;
  /** Shown to customers. A hidden choice stays in the sheet and on the people who picked it. */
  active: boolean;
  sort: number;
  created_at: string;
  updated_at: string;
  /** Size of the picture in bytes; 0 when it has none. */
  bytes: number;
};

/** One row of the Queue tab: someone checked in on a day. Their number is their place among that day's rows. */
export type QueueEntry = { row: number; day: string; customer_id: string };

/**
 * What a station is for. The site treats four kinds specially and the team may add any number
 * of plain steps between them:
 *   checkin  – where a booking becomes a person with a queue number (always the first station)
 *   choose   – where props and a pose are picked
 *   shoot    – the camera (there is always one)
 *   checkout – where the balance is paid and the photos are sent
 *   step     – anything else the team adds (gown fitting, printing, …)
 */
export type StationKind = "checkin" | "choose" | "shoot" | "checkout" | "step";

/** One row of the Stations tab. The team adds, renames, reorders and removes these. */
export type Station = {
  row: number; // 0 for a built-in station that is not in the sheet yet
  id: string;
  name: string;
  kind: StationKind;
  sort: number;
  /** A removed station stays in the sheet with this off, so it can be brought back. */
  active: boolean;
  created_at: string;
  updated_at: string;
  /** Which session goes through it: "" both, or only "studio" or "outdoor" (an outdoor camera). */
  product: "" | "studio" | "outdoor";
};

/** Where someone is on the booth day: a station, or past the last one. */
export type Place = { id: string; kind: StationKind | "finished"; name: string };

/** One row of the Slots tab. The same date and time may be there once for each product. */
export type Slot = { product: Product; date: string; time: string; open: boolean };

export type SlotState = Slot & {
  state: "free" | "held" | "submitted" | "confirmed";
  claim: Claim | null;
};

export type Settings = {
  event_name: string;
  registration_open: boolean;
  package_price: number;
  package_description: string;
  deposit_amount: number;
  outdoor_open: boolean;
  outdoor_price: number;
  outdoor_deposit: number;
  outdoor_description: string;
  outdoor_included_prints: number;
  outdoor_shoot_minutes: number;
  included_prints: number;
  price_minimal_frame: number;
  price_luxury_frame: number;
  price_extra_print: number;
  price_extra_time: number;
  price_external_print: number;
  hold_minutes: number;
  reject_hold_hours: number;
  late_minutes: number;
  reminder_minutes: number;
  shoot_minutes: number;
  /** Minutes in one unit of extra time: a shoot that runs over gets a unit per started block. 0: none. */
  extra_time_minutes: number;
  board_open: boolean;
  board_names: boolean;
  promptpay_account_name: string;
  promptpay_qr_image: string;
  early_bird_cutoff: string;
  early_bird_offer: string;
  /** Free prints an Early Bird gets, in place of the session's included prints. */
  early_bird_prints: number;
  /** Rehearsal days, comma-separated dates: left out of the Sales tab. */
  test_days: string;
  full_price_days: string;
  /** Bag drop-off: whether customers can ask for it, the price of one bag, and the note they agree to. */
  bag_open: boolean;
  bag_price: number;
  bag_disclaimer: string;
  contact: string;
  drive_parent_folder_id: string;
  email_photo_subject: string;
  email_photo_body: string;
  email_confirm_subject: string;
  email_confirm_body: string;
  email_reject_subject: string;
  email_reject_body: string;
  email_reminder_subject: string;
  email_reminder_body: string;
};

export type Order = {
  all_prints: number;
  free_prints: number;
  luxury_frames: number;
  minimal_frames: number;
  extra_time: number;
  external_print: number;
};

/** What the booth keeps a count of. */
export type StockItem = "minimal_frame" | "luxury_frame" | "paper";

/** A quick sale at the booth: frames or prints sold on their own, outside a session's order. */
export type QuickSale = {
  row: number;
  sale_id: string;
  at: string;
  by: string;
  minimal_frames: number;
  luxury_frames: number;
  extra_prints: number;
  external_prints: number;
  total: number;
  method: "cash" | "promptpay";
  note: string;
  /** Set when the sale was voided: it no longer counts. */
  void_at: string;
  void_by: string;
};

/** A change to the stock: received (positive) or a correction (either way). */
export type StockMove = { row: number; at: string; by: string; item: StockItem; qty: number; note: string };

/** Where a bag drop-off stands, as stored: asked for, slip sent, slip rejected, paid, or cancelled. */
export type BagStatus = "requested" | "waiting" | "rejected" | "paid" | "cancelled";

/** One row of the Bags tab: a customer's bags left at the booth while they shoot. */
export type Bag = {
  row: number;
  bag_id: string;
  /** The person's first-session id: a drop-off belongs to the person, not to one session. */
  customer_id: string;
  name: string;
  phone: string;
  /** How many bags. */
  bags: number;
  total: number;
  created_at: string;
  status: BagStatus;
  /** The latest slip sent for it, and when. */
  slip_id: string;
  slip_at: string;
  /** Why staff rejected the slip. */
  reason: string;
  method: "" | "cash" | "promptpay";
  decided_by: string;
  decided_at: string;
  /** The drop-off's number, e.g. "BG-007", given when it is paid. Staff write it on the tag. */
  ref_no: string;
  /** When the bags were left with staff, and when they were given back. */
  dropped_at: string;
  dropped_by: string;
  returned_at: string;
  returned_by: string;
  cancelled_at: string;
  cancelled_by: string;
  /** The picture staff took of the bags when they were left (an id in the Slips tab), or "". */
  photo_id: string;
};
