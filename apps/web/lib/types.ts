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

/** One row of the Bookings tab: one attempt to hold one slot. */
export type Claim = {
  row: number; // 1-based row in the sheet at the time it was read
  claim_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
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
  email_status?: EmailStatus;
  email_at?: string; // when that email was tried, Bangkok time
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
};

export type Slot = { date: string; time: string; open: boolean };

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
  included_prints: number;
  price_minimal_frame: number;
  price_luxury_frame: number;
  price_extra_print: number;
  price_extra_time: number;
  price_external_print: number;
  hold_minutes: number;
  reject_hold_hours: number;
  late_minutes: number;
  promptpay_account_name: string;
  promptpay_qr_image: string;
  early_bird_cutoff: string;
  contact: string;
  drive_parent_folder_id: string;
  email_photo_subject: string;
  email_photo_body: string;
  email_confirm_subject: string;
  email_confirm_body: string;
  email_reject_subject: string;
  email_reject_body: string;
};

export type Order = {
  all_prints: number;
  free_prints: number;
  luxury_frames: number;
  minimal_frames: number;
  extra_time: number;
  external_print: number;
};
