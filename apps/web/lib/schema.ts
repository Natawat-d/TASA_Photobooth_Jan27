import { MAX_CHOICE_CHUNKS } from "./choices";
import { tabPrefix } from "./env";
import { MAX_SLIP_CHUNKS } from "./slips";

/** The tabs of the spreadsheet. Row 1 of each is a header; columns are found by header name. */
export const TABS = {
  settings: "Settings",
  slots: "Slots",
  staff: "Staff",
  customers: "Customers",
  bookings: "Bookings",
  slips: "Slips",
  choices: "Choices",
  queue: "Queue",
  stations: "Stations",
  log: "Log",
  sales: "Sales",
  stock: "Stock",
  bags: "Bags",
} as const;

export type TabKey = keyof typeof TABS;

/** The real tab name, with the test prefix when one is set. */
export function tabTitle(key: TabKey): string {
  return tabPrefix() + TABS[key];
}

export const SETTINGS_COLS = ["key", "value", "description"] as const;
/** `product` is studio or outdoor; a blank cell is studio. It is last so that older sheets only gain a column. */
export const SLOT_COLS = ["date", "time", "open", "product"] as const;
export const STAFF_COLS = ["email", "name"] as const;

export const CUSTOMER_COLS = [
  "id",
  "created_at",
  "email",
  "name",
  "student_id",
  "program",
  "photo_email",
  "whatsapp",
  "minimal_frames",
  "luxury_frames",
  "extra_prints",
  "notes",
  "consent_at",
  "source",
  "pass_code",
  "arrived_at",
  "started_at",
  "done_at",
  "no_show_at",
  "cancelled_at",
  "order_saved_at",
  "o_all_prints",
  "o_free_prints",
  "o_luxury_frames",
  "o_minimal_frames",
  "o_extra_time",
  "o_external_print",
  "o_note",
  "balance_due",
  "balance_paid",
  "paid_at",
  "photo_email_sent_at",
  "photo_email_sent_by",
  "updated_at",
  "picks",
  "picked_at",
  "station",
  "station_at",
  "pay_slip_id",
  "pay_amount",
  "pay_status",
  "pay_sent_at",
  "pay_reason",
  "pay_decided_by",
  "pay_decided_at",
  "paid_transfer",
  "round",
  "round_of",
  "test",
  "product",
  "photo_folder_id",
] as const;

export const CUSTOMER_NUMBER_COLS = new Set<string>([
  "minimal_frames",
  "luxury_frames",
  "extra_prints",
  "o_all_prints",
  "o_free_prints",
  "o_luxury_frames",
  "o_minimal_frames",
  "o_extra_time",
  "o_external_print",
  "balance_due",
  "balance_paid",
  "pay_amount",
  "paid_transfer",
  "round",
]);

export const CLAIM_COLS = [
  "claim_id",
  "customer_id",
  "customer_name",
  "customer_email",
  "date",
  "time",
  "status",
  "claimed_at",
  "hold_until",
  "slip_id",
  "reject_reason",
  "decided_by",
  "decided_at",
  "created_by",
  "updated_at",
  "email_status",
  "email_at",
  "reminder_status",
  "reminder_at",
  "product",
  "ref_no",
  "deposit_at",
  "deposit_amount",
] as const;

export const CLAIM_STATUSES = ["held", "submitted", "confirmed", "lost", "released", "cancelled"] as const;

/** The Slips tab is written and read by position: six details, then the image text in pieces. */
export const SLIP_META_COLS = ["slip_id", "customer_id", "claim_id", "created_at", "bytes", "chunks"] as const;
export const SLIP_COLS = [
  ...SLIP_META_COLS,
  ...Array.from({ length: MAX_SLIP_CHUNKS }, (_, i) => `data_${i + 1}`),
] as const;

/**
 * The Choices tab (props and poses) is written and read by position, like Slips: nine
 * details, then the picture's text in pieces.
 */
export const CHOICE_META_COLS = ["id", "kind", "name", "active", "sort", "created_at", "updated_at", "bytes", "chunks"] as const;
export const CHOICE_COLS = [
  ...CHOICE_META_COLS,
  ...Array.from({ length: MAX_CHOICE_CHUNKS }, (_, i) => `data_${i + 1}`),
] as const;

/** The Queue tab, by position: one line per person and day, added when they check in. */
export const QUEUE_COLS = ["day", "customer_id", "at"] as const;

/**
 * The Stations tab, by position: the stations of the booth day, which the team edits on the
 * Stations page. `kind` is checkin, choose, shoot, checkout or step.
 */
export const STATION_COLS = ["id", "name", "kind", "sort", "active", "created_at", "updated_at", "product"] as const;
export const STATION_KINDS = ["checkin", "choose", "shoot", "checkout", "step"] as const;

/**
 * The Log tab, by position: one line per step staff cannot simply undo (a reset, a next
 * round), with what was there before. Written only; the site never reads it back.
 */
export const LOG_COLS = ["at", "actor", "customer_id", "name", "round", "action", "before"] as const;

/**
 * The Sales tab, by position: one row per quick sale at the booth (frames or prints sold on
 * their own, outside a session's order). A voided sale keeps its row, with `void_at` filled.
 */
export const SALE_COLS = ["sale_id", "at", "by", "minimal_frames", "luxury_frames", "extra_prints", "external_prints", "total", "method", "note", "void_at", "void_by"] as const;

/** The Stock tab, by position: one row per change staff make (stock received, or a correction). */
export const STOCK_COLS = ["at", "by", "item", "qty", "note"] as const;

/**
 * The Bags tab, by position: one row per bag drop-off a customer asks for. Its number (BG-001)
 * comes from its row, so rows are never deleted or sorted; a cancelled one keeps its row.
 * `photo_id` is the picture staff took of the bags (kept in the Slips tab), if they took one.
 */
export const BAG_COLS = [
  "bag_id",
  "customer_id",
  "name",
  "phone",
  "bags",
  "photo_id",
  "total",
  "created_at",
  "status",
  "slip_id",
  "slip_at",
  "reason",
  "method",
  "decided_by",
  "decided_at",
  "ref_no",
  "dropped_at",
  "dropped_by",
  "returned_at",
  "returned_by",
  "cancelled_at",
  "cancelled_by",
] as const;

export const TAB_COLS: Record<TabKey, readonly string[]> = {
  settings: SETTINGS_COLS,
  slots: SLOT_COLS,
  staff: STAFF_COLS,
  customers: CUSTOMER_COLS,
  bookings: CLAIM_COLS,
  slips: SLIP_COLS,
  choices: CHOICE_COLS,
  queue: QUEUE_COLS,
  stations: STATION_COLS,
  log: LOG_COLS,
  sales: SALE_COLS,
  stock: STOCK_COLS,
  bags: BAG_COLS,
};

export class SchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchemaError";
  }
}

/** Maps each header to its column position, and fails with a clear message if one is missing. */
export function headerIndex(key: TabKey, header: string[] | undefined): Map<string, number> {
  const index = new Map<string, number>();
  (header ?? []).forEach((cell, i) => {
    const name = (cell ?? "").trim();
    if (name && !index.has(name)) index.set(name, i);
  });
  const missing = TAB_COLS[key].filter((col) => !index.has(col));
  if (missing.length > 0) {
    throw new SchemaError(
      `The ${TABS[key]} tab is missing the column${missing.length > 1 ? "s" : ""} ${missing
        .map((m) => `"${m}"`)
        .join(", ")}. Restore the header in row 1, or run "npm run setup-sheet".`,
    );
  }
  return index;
}

/**
 * The rehearsal tabs that may be deleted: only this app's own tabs, and only when they carry
 * a prefix. With no prefix the names are the real tabs, so it refuses.
 */
export function testTabsToDrop(titles: string[], prefix: string): string[] {
  if (!prefix.trim()) {
    throw new SchemaError("No tab prefix is set, so these would be the real tabs. Nothing was deleted.");
  }
  const mine = new Set<string>(Object.values(TABS).map((name) => prefix + name));
  return titles.filter((title) => mine.has(title));
}
