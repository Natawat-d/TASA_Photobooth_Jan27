// Searching and grouping the customer list in the staff console. Pure.

import { readRefNo } from "./deposit";
import { paidOf } from "./orderPay";
import { extraTimeUnits, sessionProduct, shootMinutesLeft } from "./products";
import { parseIsoMs, slotStartMs, todayBangkok } from "./time";
import type { Settings, Status } from "./types";
import type { StaffCustomer } from "./view";

export type FilterKey = "all" | "no_slot" | "unpaid" | "slips" | "confirmed" | "at_booth" | "done" | "to_pay" | "photos" | "other" | "test";

/**
 * Where a customer's money at the booth stands. "open" until staff save an order: then
 * `owed` is what is expected. After that it is paid, part paid or unpaid against what was
 * due when the order was saved. A later change of prices, or of the booking, does not turn
 * a paid order into a debt.
 */
export type Payment = { state: "open" | "unpaid" | "part" | "paid"; owed: number };

export function paymentOf(c: StaffCustomer): Payment {
  if (!c.order_saved_at) return { state: "open", owed: c.balance.due };
  const due = c.balance_due;
  const paid = paidOf(c);
  if (paid >= due) return { state: "paid", owed: 0 };
  return { state: paid > 0 ? "part" : "unpaid", owed: due - paid };
}

/** `statuses` narrows by step of the journey; `also`, when given, must hold as well. */
export const FILTERS: { key: FilterKey; label: string; statuses: Status[] | null; also?: (c: StaffCustomer) => boolean }[] = [
  { key: "all", label: "All", statuses: null },
  // A deposit slip, or a slip for the rest of the order
  { key: "slips", label: "Slip to check", statuses: null, also: (c) => c.status === "slip_submitted" || c.pay_status === "waiting" },
  { key: "confirmed", label: "Confirmed", statuses: ["confirmed"] },
  { key: "unpaid", label: "Waiting for deposit", statuses: ["slot_held", "slip_rejected"] },
  { key: "no_slot", label: "No slot", statuses: ["registered"] },
  { key: "at_booth", label: "At the booth", statuses: ["arrived", "shooting"] },
  { key: "done", label: "Done", statuses: ["done"] },
  { key: "to_pay", label: "Done, not paid", statuses: ["done"], also: (c) => paymentOf(c).state !== "paid" },
  { key: "photos", label: "Photos to send", statuses: ["done"], also: (c) => !c.photo_email_sent_at },
  { key: "other", label: "No-show / cancelled", statuses: ["no_show", "cancelled"] },
  { key: "test", label: "Test accounts", statuses: null, also: (c) => c.test === "yes" },
];

const inFilter = (f: (typeof FILTERS)[number], c: StaffCustomer) => (!f.statuses || f.statuses.includes(c.status)) && (!f.also || f.also(c));

const digits = (value: string) => value.replace(/\D/g, "");

/** A phone number without its country code or leading zero, so 081… and +6681… compare equal. */
function localPhone(value: string): string {
  const d = digits(value);
  if (d.startsWith("66") && d.length > 9) return d.slice(2);
  return d.replace(/^0+/, "");
}

/** True when every word typed is found somewhere in the customer's details. */
export function matchesQuery(c: StaffCustomer, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const ref = c.booking?.ref_no ?? "";
  if (ref && readRefNo(query) === ref) return true;
  const text = [ref, c.name, c.email, c.photo_email, c.student_id, c.program, c.whatsapp, c.pass_code, c.id].join("\n").toLowerCase();
  const phone = localPhone(c.whatsapp);
  return words.every((word) => {
    if (text.includes(word)) return true;
    const typed = localPhone(word);
    return /^[+\d][\d\s-]*$/.test(word) && typed.length >= 4 && phone.includes(typed);
  });
}

export function filterCustomers(list: StaffCustomer[], filter: FilterKey, query: string): StaffCustomer[] {
  const chosen = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  return list.filter((c) => inFilter(chosen, c) && matchesQuery(c, query));
}

export function countByFilter(list: StaffCustomer[]): Record<FilterKey, number> {
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, 0])) as Record<FilterKey, number>;
  for (const c of list) {
    for (const f of FILTERS) {
      if (inFilter(f, c)) counts[f.key]++;
    }
  }
  return counts;
}

/** Everyone with a slot on a day, in time order. */
export function dayList(list: StaffCustomer[], date: string): StaffCustomer[] {
  return list
    .filter((c) => c.booking?.date === date)
    .sort((a, b) => a.booking!.time.localeCompare(b.booking!.time) || a.name.localeCompare(b.name));
}

/**
 * People at the booth on a day who have no slot on it: walk-ins, and people booked on another
 * day. Anyone there right now is listed, and so is anyone who came on that day and is done,
 * so their payment and photos can still be followed on the booth-day list.
 */
export function boothExtras(list: StaffCustomer[], day: string): StaffCustomer[] {
  return list
    .filter((c) => c.booking?.date !== day && (c.status === "arrived" || c.status === "shooting" || (Boolean(c.arrived_at) && c.arrived_at.slice(0, 10) === day && c.status === "done")))
    .sort((a, b) => a.arrived_at.localeCompare(b.arrived_at) || a.name.localeCompare(b.name));
}

/** What was paid for orders on a day, at the booth or by an approved slip, and by how many people. */
export function collectedOn(list: StaffCustomer[], day: string): { amount: number; people: number } {
  // A test account's money is not real.
  const payers = list.filter((c) => c.test !== "yes" && paidOf(c) > 0 && c.paid_at.slice(0, 10) === day);
  return { amount: payers.reduce((sum, c) => sum + paidOf(c), 0), people: payers.length };
}

/** A confirmed customer who has not arrived although their slot started more than `lateMinutes` ago. */
export function isLate(c: StaffCustomer, nowMs: number, lateMinutes: number): boolean {
  if (c.status !== "confirmed" || !c.booking) return false;
  return nowMs > slotStartMs(c.booking.date, c.booking.time) + lateMinutes * 60_000;
}

/** The day the booth-day views open on: today, else the next booth day, else the last one. */
export function defaultDay(days: string[], today: string): string {
  const sorted = [...new Set(days)].sort();
  if (sorted.length === 0) return "";
  return sorted.find((d) => d >= today) ?? sorted[sorted.length - 1];
}

/**
 * Links for phoning or messaging the number a customer gave, or null when the box holds
 * something else (a LINE ID, a note). When two numbers were typed, the first is used.
 *
 * WhatsApp needs the country code. It is known when the number was typed with + or 00, when
 * it is a Thai mobile number (ten digits starting with 0, or 66 and nine more), or when it is
 * long enough to carry one. Otherwise there is only a call link with the digits as typed:
 * a guess at the country would open a chat with a stranger.
 */
export function phoneLinks(raw: string): { tel: string; whatsapp: string | null } | null {
  const typed = (raw ?? "").trim();
  if (/[a-z]/i.test(typed)) return null;
  const parts = typed.split(/[\/,;]/).filter((part) => digits(part).length >= 8);
  const one = (parts[0] ?? typed).replace(/\(0\)/g, ""); // "+66 (0)81…": the 0 is not dialled
  const d = digits(one);
  if (d.length < 8 || d.length > 15) return null;
  const plus = /^\D*\+/.test(one);
  let international: string | null = null;
  if (plus) international = d;
  else if (d.startsWith("00")) international = d.slice(2);
  else if (d.length === 10 && d.startsWith("0")) international = `66${d.slice(1)}`;
  else if (d.length === 11 && d.startsWith("66")) international = d;
  else if (d.length >= 11 && !d.startsWith("0")) international = d;
  if (!international) return { tel: `tel:${d}`, whatsapp: null };
  return { tel: `tel:+${international}`, whatsapp: `https://wa.me/${international}` };
}

const some = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What the customer takes on top of the plain package: from the order once one is saved, else as registered. */
export function addOnsOf(c: StaffCustomer): string[] {
  const o = c.order;
  return [
    [Math.max(0, o.all_prints - o.free_prints), "extra print", "extra prints"],
    [o.luxury_frames, "luxury frame", "luxury frames"],
    [o.minimal_frames, "minimal frame", "minimal frames"],
    [o.extra_time, "extra time", "extra time"],
    [o.external_print, "external print", "external prints"],
  ]
    .filter(([n]) => (n as number) > 0)
    .map(([n, one, many]) => some(n as number, one as string, many as string));
}

export type Board = {
  /**
   * Everyone in front of the camera, with the minutes they have left (below zero: running over;
   * null: start time unreadable), and the units of extra time Done would add now.
   */
  shooting: { customer: StaffCustomer; minutesLeft: number | null; extraTime: number }[];
  /** Who goes in next, in order: people at the booth, then the day's confirmed bookings by time, the late ones last. */
  queue: StaffCustomer[];
  /** Confirmed for a slot that has started, and not here: the people to phone. */
  toCall: StaffCustomer[];
};

/**
 * False only for a time that can be read and falls on another day. Someone left "arrived" or
 * "shooting" since yesterday is not part of today's line; they stay in the lists below the
 * board, where Done or Undo clears them.
 */
function onDay(iso: string, day: string): boolean {
  const ms = parseIsoMs(iso);
  return !Number.isFinite(ms) || todayBangkok(ms) === day;
}

/** The live picture of a booth day: who is shooting, who is next, who to phone. */
export function boothBoard(
  list: StaffCustomer[],
  day: string,
  nowMs: number,
  settings: Pick<Settings, "shoot_minutes" | "outdoor_shoot_minutes" | "extra_time_minutes" | "late_minutes">,
): Board {
  const shooting = list
    .filter((c) => c.status === "shooting" && onDay(c.started_at, day))
    .sort((a, b) => a.started_at.localeCompare(b.started_at))
    // An outdoor shoot has its own length.
    .map((customer) => {
      const product = sessionProduct(customer, customer.booking);
      return {
        customer,
        minutesLeft: shootMinutesLeft(settings, product, customer.started_at, nowMs),
        extraTime: extraTimeUnits(settings, product, customer.started_at, nowMs),
      };
    });

  // The line of people at the booth. A slot keeps its place for someone who came in time;
  // someone who came after their slot time, or has no slot today, stands where they arrived.
  const place = (c: StaffCustomer) => {
    const arrived = c.arrived_at.slice(11, 16);
    return c.booking?.date === day && c.booking.time > arrived ? c.booking.time : arrived;
  };
  const waiting = list
    .filter((c) => c.status === "arrived" && onDay(c.arrived_at, day))
    .sort((a, b) => place(a).localeCompare(place(b)) || a.arrived_at.localeCompare(b.arrived_at));
  // Then the confirmed bookings by time. The ones already late go last: they may not come,
  // and the person to get ready next is the one still expected.
  const coming = dayList(list, day).filter((c) => c.status === "confirmed");
  const late = (c: StaffCustomer) => isLate(c, nowMs, settings.late_minutes);

  return {
    shooting,
    queue: [...waiting, ...coming.filter((c) => !late(c)), ...coming.filter(late)],
    toCall: coming.filter((c) => slotStartMs(c.booking!.date, c.booking!.time) <= nowMs),
  };
}
