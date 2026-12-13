// Who is due a reminder email shortly before their slot. Pure: no reading, writing or sending here.

import { deriveStatus, liveClaimOf } from "./booking";
import { parseIsoMs, slotStartMs } from "./time";
import type { Claim, Customer, ReminderStatus, Settings } from "./types";

/** With fewer minutes than this to go, no reminder is sent: an email would arrive too late to help. */
export const REMINDER_MIN_LEFT = 5;
/** A reminder that failed is tried again after this long. One still "sending" after this long is stuck. */
export const REMINDER_RETRY_MS = 5 * 60_000;
/**
 * How many minutes early a reminder may go out. The timer runs every 15 minutes and may be
 * that late, so it sends up to this much ahead of `reminder_minutes` (see `dueReminders`).
 */
export const REMINDER_SLACK_MINUTES = 15;

export type DueReminder = { claim: Claim; customer: Customer; minutesLeft: number };

type Source = { settings: Pick<Settings, "reminder_minutes">; customers: Customer[]; claims: Claim[] };

const KNOWN: readonly string[] = ["sending", "sent", "failed", "test"];
// The same plain-address rule as lib/email.ts, kept here so this file stays free of the mailer.
const EMAIL_RE = /^[^\s@,;<>()[\]:\\"]+@[^\s@,;<>()[\]:\\"]+\.[^\s@,;<>()[\]:\\"]+$/;

/**
 * What the sheet's reminder_status cell means. People type into the sheet, so anything that
 * is not one of the four known words counts as "sent": nothing goes out by surprise, and
 * clearing the cell is the way to have a reminder sent again.
 */
export function reminderStatusOf(raw: string | undefined): ReminderStatus {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "";
  return KNOWN.includes(value) ? (value as ReminderStatus) : "sent";
}

/**
 * True when a reminder was begun minutes ago and its outcome was never noted: the server
 * stopped half-way, or the sheet refused the note. The email may or may not have gone out,
 * so it is not sent again (that could be a second email) and staff are told instead.
 */
export function reminderStuck(rawStatus: string | undefined, at: string | undefined, nowMs: number): boolean {
  if (reminderStatusOf(rawStatus) !== "sending") return false;
  const began = parseIsoMs(at ?? "");
  return !Number.isFinite(began) || nowMs - began >= REMINDER_RETRY_MS;
}

function mayTry(claim: Claim, nowMs: number): boolean {
  const status = reminderStatusOf(claim.reminder_status);
  if (status === "") return true;
  // "sending" is another server's reminder on its way, or a stuck one: never sent again here.
  if (status !== "failed") return false;
  const tried = parseIsoMs(claim.reminder_at);
  return !Number.isFinite(tried) || nowMs - tried >= REMINDER_RETRY_MS;
}

const latest = (...times: string[]) => Math.max(0, ...times.map(parseIsoMs).filter(Number.isFinite));

/**
 * The reminders to send now, soonest slot first.
 *
 * A reminder is for a confirmed booking whose customer has not arrived, once the slot is at
 * most `reminder_minutes` away. `slackMinutes` opens that window earlier: a timer that only
 * runs every so often passes how late it may be, so its reminders are early rather than late.
 */
export function dueReminders(snap: Source, nowMs: number, slackMinutes = 0): DueReminder[] {
  const lead = snap.settings.reminder_minutes;
  if (!(lead > 0)) return [];
  const out: (DueReminder & { start: number })[] = [];
  const seen = new Set<string>();
  for (const customer of snap.customers) {
    const claim = liveClaimOf(snap.claims, customer.id, nowMs);
    if (!claim || deriveStatus(customer, claim, nowMs) !== "confirmed") continue;
    // A customer row copied by hand names the same booking twice: one reminder.
    if (seen.has(claim.claim_id)) continue;
    seen.add(claim.claim_id);
    const start = slotStartMs(claim.date, claim.time);
    const left = (start - nowMs) / 60_000;
    if (!(left >= REMINDER_MIN_LEFT && left <= lead + slackMinutes)) continue;
    if (!mayTry(claim, nowMs)) continue;
    // Booked or confirmed after the earliest moment a reminder could have gone: they were told
    // a moment ago. The same line for the timer and the staff screen, whatever slack they pass.
    if (latest(claim.claimed_at, claim.decided_at) > start - (lead + REMINDER_SLACK_MINUTES) * 60_000) continue;
    if (![customer.photo_email, customer.email].some((address) => EMAIL_RE.test((address ?? "").trim()))) continue;
    out.push({ claim, customer, minutesLeft: Math.round(left), start });
  }
  return out.sort((a, b) => a.start - b.start || a.claim.row - b.claim.row).map(({ start: _start, ...due }) => due);
}
