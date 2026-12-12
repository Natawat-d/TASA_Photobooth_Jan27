// Searching and grouping the customer list in the staff console. Pure.

import { slotStartMs } from "./time";
import type { Status } from "./types";
import type { StaffCustomer } from "./view";

export type FilterKey = "all" | "no_slot" | "unpaid" | "slips" | "confirmed" | "at_booth" | "done" | "other";

export const FILTERS: { key: FilterKey; label: string; statuses: Status[] | null }[] = [
  { key: "all", label: "All", statuses: null },
  { key: "slips", label: "Slip to check", statuses: ["slip_submitted"] },
  { key: "confirmed", label: "Confirmed", statuses: ["confirmed"] },
  { key: "unpaid", label: "Waiting for deposit", statuses: ["slot_held", "slip_rejected"] },
  { key: "no_slot", label: "No slot", statuses: ["registered"] },
  { key: "at_booth", label: "At the booth", statuses: ["arrived", "shooting"] },
  { key: "done", label: "Done", statuses: ["done"] },
  { key: "other", label: "No-show / cancelled", statuses: ["no_show", "cancelled"] },
];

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
  const text = [c.name, c.email, c.photo_email, c.student_id, c.program, c.whatsapp, c.pass_code, c.id].join("\n").toLowerCase();
  const phone = localPhone(c.whatsapp);
  return words.every((word) => {
    if (text.includes(word)) return true;
    const typed = localPhone(word);
    return /^[+\d][\d\s-]*$/.test(word) && typed.length >= 4 && phone.includes(typed);
  });
}

export function filterCustomers(list: StaffCustomer[], filter: FilterKey, query: string): StaffCustomer[] {
  const statuses = FILTERS.find((f) => f.key === filter)?.statuses ?? null;
  return list.filter((c) => (!statuses || statuses.includes(c.status)) && matchesQuery(c, query));
}

export function countByFilter(list: StaffCustomer[]): Record<FilterKey, number> {
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, 0])) as Record<FilterKey, number>;
  for (const c of list) {
    for (const f of FILTERS) {
      if (!f.statuses || f.statuses.includes(c.status)) counts[f.key]++;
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
