import type { Settings } from "./types";

/**
 * Every setting the team can change in the sheet's Settings tab, with the value the app
 * falls back to when a row is missing or unreadable. `npm run setup-sheet` writes any
 * missing row; it never overwrites a value someone has changed.
 */
export const SETTING_DEFS: { key: keyof Settings; value: string; description: string }[] = [
  { key: "event_name", value: "TASA Snap Studio", description: "Name shown at the top of the site and in emails." },
  { key: "registration_open", value: "yes", description: "yes or no. Set to no to stop new registrations and bookings." },
  { key: "package_price", value: "299", description: "Base package price in baht." },
  {
    key: "package_description",
    value: "10-minute shoot · digital copies sent by email · 1 printed 6×4 photo",
    description: "What the base package includes. Shown to students.",
  },
  { key: "deposit_amount", value: "100", description: "Deposit in baht paid when booking. Counted toward the package price." },
  { key: "outdoor_open", value: "no", description: "yes or no. Set to yes to let students book the outdoor session: the slots whose product is outdoor in the Slots tab. Set its price and deposit first." },
  { key: "outdoor_price", value: "299", description: "Price of the outdoor session in baht." },
  { key: "outdoor_deposit", value: "100", description: "Deposit in baht paid when booking an outdoor session. Counted toward its price." },
  {
    key: "outdoor_description",
    value: "Outdoor shoot on campus · digital copies sent by email · 1 printed 6×4 photo",
    description: "What the outdoor session includes. Shown to students.",
  },
  { key: "included_prints", value: "1", description: "Printed photos included in the base package." },
  { key: "outdoor_included_prints", value: "0", description: "Free printed photos included in the outdoor session. 0 means none: every print is an extra print." },
  { key: "price_minimal_frame", value: "60", description: "Price of one minimal frame in baht." },
  { key: "price_luxury_frame", value: "80", description: "Price of one luxury frame in baht." },
  { key: "price_extra_print", value: "40", description: "Price of one extra 6×4 print in baht." },
  { key: "price_extra_time", value: "0", description: "Price of one unit of extra shooting time in baht." },
  { key: "price_external_print", value: "0", description: "Price of printing one photo not taken at the booth, in baht." },
  { key: "hold_minutes", value: "15", description: "Minutes a slot is held while the student pays and uploads the slip." },
  { key: "reject_hold_hours", value: "24", description: "Hours a slot stays held after a slip is rejected, so the student can upload again." },
  { key: "late_minutes", value: "10", description: "Minutes late after which staff may release the slot. Shown to students." },
  { key: "reminder_minutes", value: "30", description: "A reminder email goes out about this many minutes before a confirmed slot (up to 15 minutes earlier). Type 0 to send no reminders." },
  { key: "shoot_minutes", value: "10", description: "Length of one studio shoot in minutes. The staff console counts down from it." },
  { key: "outdoor_shoot_minutes", value: "20", description: "Length of one outdoor shoot in minutes. The staff console counts down from it." },
  { key: "extra_time_minutes", value: "5", description: "Minutes in one unit of extra time. When staff press Done, a shoot that ran over gets one unit for each started block of this many minutes over (14 minutes over: 3), added to the order at price_extra_time each. Type 0 to add none by itself." },
  { key: "board_open", value: "yes", description: "yes or no. The live queue board at /board, which anyone can open without signing in. It shows queue numbers and stations only. Set to no to switch it off." },
  { key: "board_names", value: "no", description: "yes or no. Set to yes to show first names beside the queue numbers on the live queue board. Anyone with the address can read the board." },
  { key: "promptpay_account_name", value: "", description: "Account name students should see after scanning the PromptPay QR." },
  { key: "promptpay_qr_image", value: "", description: "Address of the PromptPay QR image, e.g. /promptpay.jpg. Blank hides the QR." },
  { key: "early_bird_cutoff", value: "", description: "Deposits sent up to this Bangkok time get the Early Bird offer once staff accept the slip, e.g. 2027-01-10T23:59:59+07:00. Registering alone does not count. Blank turns it off." },
  { key: "test_days", value: "", description: "Rehearsal days, e.g. 2026-12-15 (several: comma between). Everything done on them is left out of the staff Sales tab: orders checked in, quick sales, deposits for their slots and money taken. Blank: none." },
  { key: "full_price_days", value: "", description: "Days on which booking a slot costs the full price instead of the deposit: the session and the add-ons asked for, paid by slip to book, e.g. 2026-12-17 (several: comma between). What each booking paid is kept in the Bookings tab (deposit_amount). Blank: none." },
  { key: "early_bird_offer", value: "2 free printed photos", description: "What Early Bird customers get, in words. Shown to students with the last moment to pay. Blank hides the note. The free prints themselves come from early_bird_prints." },
  { key: "early_bird_prints", value: "2", description: "Free 6x4 prints an Early Bird gets, put in their order at check-in in place of included_prints. Everyone else gets included_prints (1)." },
  { key: "bag_open", value: "yes", description: "yes or no. Bag drop-off: registered customers can ask to leave bags at the booth, pay by PromptPay and get a number (BG-001). Set to no to stop new requests." },
  { key: "bag_price", value: "50", description: "Bag drop-off: price of one bag in baht, whatever its size." },
  {
    key: "bag_disclaimer",
    value: "TASA is not responsible for any damage to or loss of items left at the bag drop-off.",
    description: "Bag drop-off: the note customers must agree to before they leave bags. Shown on their page and on the staff Bags tab.",
  },
  { key: "contact", value: "", description: "How students reach TASA, e.g. a WhatsApp number or LINE ID. Shown on the site." },
  { key: "drive_parent_folder_id", value: "", description: "ID of the Google Drive folder that holds one sub-folder of photos per customer." },
  { key: "email_photo_subject", value: "TASA-Snap-Studio - {name}", description: "Subject of the photo-link email. {name} is replaced." },
  {
    key: "email_photo_body",
    value:
      "Dear {name},\n\n     Congratulations! We are very excited to be part of celebrating this special moment with you.\nPlease find the google drive link attached below.\n\n[GG drive link]\n\nBest regards,\nTASA Snap Studio Team",
    description: "Body of the photo-link email. {name} and [GG drive link] are replaced.",
  },
  { key: "email_confirm_subject", value: "Your TASA Snap Studio slot is confirmed - {day} {time}", description: "Subject of the email sent when a slip is approved." },
  {
    key: "email_confirm_body",
    value:
      "Dear {name},\n\nWe have received your deposit. Your slot is confirmed:\n\n{day} at {time}\n{product}\n\nYour reference number: {ref}\n\nAt the booth, tell the staff this number or show the QR code on your pass:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you there,\nTASA Snap Studio Team",
    description: "Body of the approval email. {name}, {day}, {time}, {product}, {ref}, {pass_link} and {late_minutes} are replaced.",
  },
  { key: "email_reject_subject", value: "Please upload your TASA Snap Studio payment slip again", description: "Subject of the email sent when a slip is rejected." },
  {
    key: "email_reject_body",
    value:
      "Dear {name},\n\nWe could not accept the payment slip you uploaded.\n\nReason: {reason}\n\nYour slot ({product}, {day} at {time}) is still held for you for {reject_hold_hours} hours. Please upload a new slip here:\n{status_link}\n\nTASA Snap Studio Team",
    description: "Body of the rejection email. {name}, {reason}, {day}, {time}, {product}, {reject_hold_hours} and {status_link} are replaced.",
  },
  { key: "email_reminder_subject", value: "Reminder: your TASA Snap Studio slot is today at {time}", description: "Subject of the reminder email sent shortly before a slot." },
  {
    key: "email_reminder_body",
    value:
      "Dear {name},\n\nYour photo slot ({product}) is coming up: {day} at {time}, in about {minutes} minutes.\n\nYour reference number: {ref}\n\nPlease come to the booth a few minutes early. Tell the staff this number or show the QR code on your pass:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you soon,\nTASA Snap Studio Team",
    description: "Body of the reminder email. {name}, {day}, {time}, {product}, {ref}, {minutes}, {pass_link} and {late_minutes} are replaced.",
  },
];

/**
 * Default texts from earlier versions of the site. A sheet that still holds one of these, to
 * the letter, has never had that text edited, so `npm run setup-sheet` may move it on to the
 * current default. A text the team has changed in any way is theirs and is left alone.
 */
const EARLIER_DEFAULTS: Partial<Record<keyof Settings, string[]>> = {
  // The oldest of each is from before the outdoor session and does not say which session the
  // slot is for; the next one is from before the reference number.
  email_confirm_body: [
    "Dear {name},\n\nWe have received your deposit. Your slot is confirmed:\n\n{day} at {time}\n{product}\n\nPlease show your pass at the booth:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you there,\nTASA Snap Studio Team",
    "Dear {name},\n\nWe have received your deposit. Your slot is confirmed:\n\n{day} at {time}\n\nPlease show your pass at the booth:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you there,\nTASA Snap Studio Team",
  ],
  email_reject_body: [
    "Dear {name},\n\nWe could not accept the payment slip you uploaded.\n\nReason: {reason}\n\nYour slot ({day} at {time}) is still held for you for {reject_hold_hours} hours. Please upload a new slip here:\n{status_link}\n\nTASA Snap Studio Team",
  ],
  email_reminder_body: [
    "Dear {name},\n\nYour photo slot ({product}) is coming up: {day} at {time}, in about {minutes} minutes.\n\nPlease come to the booth a few minutes early and show your pass:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you soon,\nTASA Snap Studio Team",
    "Dear {name},\n\nYour photo slot is coming up: {day} at {time}, in about {minutes} minutes.\n\nPlease come to the booth a few minutes early and show your pass:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you soon,\nTASA Snap Studio Team",
  ],
};

/** The current default for a setting whose value is still an earlier default; null when there is nothing to do. */
export function upgradedDefault(key: string, current: string): string | null {
  const earlier = EARLIER_DEFAULTS[key as keyof Settings];
  if (!earlier?.includes(current)) return null;
  return SETTING_DEFS.find((d) => d.key === key)?.value ?? null;
}

const NUMBER_KEYS = new Set<keyof Settings>([
  "package_price",
  "deposit_amount",
  "outdoor_price",
  "outdoor_deposit",
  "outdoor_included_prints",
  "outdoor_shoot_minutes",
  "included_prints",
  "price_minimal_frame",
  "price_luxury_frame",
  "price_extra_print",
  "price_extra_time",
  "price_external_print",
  "hold_minutes",
  "reject_hold_hours",
  "late_minutes",
  "reminder_minutes",
  "shoot_minutes",
  "extra_time_minutes",
  "early_bird_prints",
  "bag_price",
]);

const BOOLEAN_KEYS = new Set<keyof Settings>(["registration_open", "outdoor_open", "board_open", "board_names", "bag_open"]);

export function parseBool(value: string): boolean {
  return ["yes", "y", "true", "1", "open"].includes(value.trim().toLowerCase());
}

/** Whole, non-negative number, or null. */
export function parseCount(value: unknown): number | null {
  const s = String(value ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s));
}

export function parseSettings(rows: { key: string; value: string }[]): Settings {
  const fromSheet = new Map(rows.map((r) => [r.key.trim(), r.value ?? ""]));
  const out: Record<string, string | number | boolean> = {};
  for (const def of SETTING_DEFS) {
    const raw = fromSheet.has(def.key) ? (fromSheet.get(def.key) as string) : def.value;
    if (NUMBER_KEYS.has(def.key)) {
      out[def.key] = parseCount(raw) ?? (parseCount(def.value) as number);
    } else if (BOOLEAN_KEYS.has(def.key)) {
      out[def.key] = parseBool(raw);
    } else {
      out[def.key] = raw;
    }
  }
  return out as unknown as Settings;
}

/** Replaces {name} style placeholders. Unknown placeholders are left as they are. */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}
