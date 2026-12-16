// Every record as a CSV file staff can open in Excel: the orders of each session, the bookings
// and deposits, quick sales, stock, bag drop-offs and the Log tab. Pure: built from a snapshot.

import { deriveStatus, liveClaimOf } from "./booking";
import { depositPaid, earlyBirdOf } from "./deposit";
import { owedOf } from "./orderPay";
import { sessionProduct } from "./products";
import { queueNoOf } from "./stations";
import type { Snapshot } from "./store";
import { todayBangkok } from "./time";

type Cell = string | number | null | undefined;

/**
 * One cell. Text that starts like a formula (= + - @) gets a leading ' so Excel shows it rather
 * than runs it: a name or a note typed by anyone must never become a formula. Numbers stay numbers.
 */
function cell(v: Cell): string {
  if (v === null || v === undefined) return "";
  let text = typeof v === "number" ? String(v) : v;
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A CSV file: a byte-order mark first so Excel reads Thai and ฿, and CRLF line ends. */
export function toCsv(header: string[], rows: Cell[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

const ORDER_HEADER = [
  "day", "queue_no", "name", "student_id", "program", "google_account", "photo_email", "whatsapp",
  "session", "round", "status", "early_bird", "deposit_paid", "ref_no", "slot_day", "slot_time",
  "all_prints", "free_prints", "luxury_frames", "minimal_frames", "extra_time", "external_prints",
  "due", "paid_at_booth", "paid_by_slip", "owed", "paid_at", "order_note",
  "registered_at", "arrived_at", "started_at", "done_at", "photos_sent_at", "cancelled_at", "test", "id",
];

function orders(snap: Snapshot, nowMs: number): Cell[][] {
  return snap.customers
    .filter((c) => c.id) // a record removed from the sheet keeps its row with the id blanked
    .map((c) => {
      const claim = liveClaimOf(snap.claims, c.id, nowMs);
      const day = c.arrived_at.slice(0, 10);
      const saved = Boolean(c.order_saved_at);
      return [
        day, day ? queueNoOf(snap.queue, c.id, day) : null, c.name, c.student_id, c.program, c.email, c.photo_email, c.whatsapp,
        sessionProduct(c, claim), c.round, deriveStatus(c, claim, nowMs), earlyBirdOf(snap.settings, claim, nowMs).state === "yes" ? "yes" : "no",
        claim && depositPaid(claim) ? "yes" : "no", claim?.ref_no ?? "", claim?.date ?? "", claim?.time ?? "",
        saved ? c.o_all_prints : null, saved ? c.o_free_prints : null, saved ? c.o_luxury_frames : null, saved ? c.o_minimal_frames : null,
        saved ? c.o_extra_time : null, saved ? c.o_external_print : null,
        saved ? c.balance_due : null, c.balance_paid, c.paid_transfer, owedOf(c), c.paid_at, c.o_note,
        c.created_at, c.arrived_at, c.started_at, c.done_at, c.photo_email_sent_at, c.cancelled_at, c.test === "yes" ? "yes" : "no", c.id,
      ];
    });
}

const BOOKING_HEADER = ["ref_no", "name", "google_account", "session", "slot_day", "slot_time", "status", "booked_at", "deposit_sent_at", "decided_by", "decided_at", "reject_reason", "made_by", "claim_id", "customer_id"];

function bookings(snap: Snapshot): Cell[][] {
  return snap.claims
    .filter((k) => k.claim_id)
    .map((k) => [k.ref_no, k.customer_name, k.customer_email, k.product, k.date, k.time, k.status, k.claimed_at, k.deposit_at, k.decided_by, k.decided_at, k.reject_reason, k.created_by, k.claim_id, k.customer_id]);
}

const SALE_HEADER = ["sale_id", "at", "by", "minimal_frames", "luxury_frames", "extra_prints", "external_prints", "total", "method", "note", "void_at", "void_by"];

const quickSales = (snap: Snapshot): Cell[][] =>
  (snap.sales ?? []).map((s) => [s.sale_id, s.at, s.by, s.minimal_frames, s.luxury_frames, s.extra_prints, s.external_prints, s.total, s.method, s.note, s.void_at, s.void_by]);

const stock = (snap: Snapshot): Cell[][] => (snap.stockMoves ?? []).map((m) => [m.at, m.by, m.item, m.qty, m.note]);

const BAG_HEADER = ["ref_no", "name", "phone", "bags", "total", "status", "method", "asked_at", "slip_at", "decided_by", "decided_at", "reject_reason", "dropped_at", "dropped_by", "returned_at", "returned_by", "cancelled_at", "cancelled_by", "bag_id", "customer_id"];

const bags = (snap: Snapshot): Cell[][] =>
  (snap.bags ?? [])
    .filter((b) => b.bag_id)
    .map((b) => [b.ref_no, b.name, b.phone, b.bags, b.total, b.status, b.method, b.created_at, b.slip_at, b.decided_by, b.decided_at, b.reason, b.dropped_at, b.dropped_by, b.returned_at, b.returned_by, b.cancelled_at, b.cancelled_by, b.bag_id, b.customer_id]);

/** What can be downloaded. The Log tab is not in the snapshot: the route reads it and passes it in. */
export const EXPORT_KINDS = ["orders", "bookings", "quick_sales", "stock", "bags", "log"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export function buildExport(kind: string, snap: Snapshot, nowMs: number, logRows: string[][] = []): { filename: string; csv: string } | null {
  const filename = `tasa-${kind.replace(/_/g, "-")}-${todayBangkok(nowMs)}.csv`;
  switch (kind) {
    case "orders":
      return { filename, csv: toCsv(ORDER_HEADER, orders(snap, nowMs)) };
    case "bookings":
      return { filename, csv: toCsv(BOOKING_HEADER, bookings(snap)) };
    case "quick_sales":
      return { filename, csv: toCsv(SALE_HEADER, quickSales(snap)) };
    case "stock":
      return { filename, csv: toCsv(["at", "by", "item", "qty", "note"], stock(snap)) };
    case "bags":
      return { filename, csv: toCsv(BAG_HEADER, bags(snap)) };
    case "log": {
      const [header = [], ...rows] = logRows;
      return { filename, csv: toCsv(header, rows) };
    }
    default:
      return null;
  }
}
