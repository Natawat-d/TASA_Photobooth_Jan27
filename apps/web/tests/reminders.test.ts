// Who is due a reminder email, and when. Pure rules: nothing is read or sent here.

import { describe, expect, it } from "vitest";
import { REMINDER_MIN_LEFT, REMINDER_RETRY_MS, REMINDER_SLACK_MINUTES, dueReminders, reminderStatusOf, reminderStuck } from "@/lib/reminders";
import { parseSettings } from "@/lib/settings";
import type { Claim, Customer } from "@/lib/types";
import { makeClaim, makeCustomer } from "./factories";

const DAY = "2027-01-20";
const at = (hhmm: string) => Date.parse(`${DAY}T${hhmm}:00+07:00`);
const iso = (hhmm: string) => `${DAY}T${hhmm}:00+07:00`;

const settings = (minutes = "30") => parseSettings([{ key: "reminder_minutes", value: minutes }]);

/** Ann, confirmed for 09:00, booked and approved days ago. */
const ann = makeCustomer({ id: "c-ann", name: "Ann", email: "ann@example.com", photo_email: "ann@personal.example" });
const annClaim = (over: Partial<Claim> = {}) =>
  makeClaim({
    row: 2,
    claim_id: "b-ann",
    customer_id: "c-ann",
    date: DAY,
    time: "09:00",
    status: "confirmed",
    hold_until: "",
    claimed_at: "2027-01-10T09:55:00+07:00",
    decided_at: "2027-01-10T11:00:00+07:00",
    ...over,
  });

const due = (nowMs: number, opts: { customers?: Customer[]; claims?: Claim[]; minutes?: string; slack?: number } = {}) =>
  dueReminders(
    { settings: settings(opts.minutes), customers: opts.customers ?? [ann], claims: opts.claims ?? [annClaim()] },
    nowMs,
    opts.slack ?? 0,
  ).map((d) => d.claim.claim_id);

describe("dueReminders: when", () => {
  it("is not due before the reminder time, and is due from it", () => {
    expect(due(at("08:29"))).toEqual([]);
    expect(due(at("08:30"))).toEqual(["b-ann"]);
    expect(due(at("08:40"))).toEqual(["b-ann"]);
  });

  it("follows the number of minutes in Settings", () => {
    expect(due(at("07:59"), { minutes: "60" })).toEqual([]);
    expect(due(at("08:00"), { minutes: "60" })).toEqual(["b-ann"]);
  });

  it("sends none at all when the setting is 0", () => {
    expect(due(at("08:40"), { minutes: "0" })).toEqual([]);
  });

  it("lets a timer that only runs now and then start earlier by its slack", () => {
    expect(due(at("08:14"), { slack: 15 })).toEqual([]);
    expect(due(at("08:15"), { slack: 15 })).toEqual(["b-ann"]);
  });

  it("is too late with only a few minutes to go, or after the slot has started", () => {
    const last = at("09:00") - REMINDER_MIN_LEFT * 60_000;
    expect(due(last)).toEqual(["b-ann"]);
    expect(due(last + 1000)).toEqual([]);
    expect(due(at("09:05"))).toEqual([]);
  });

  it("tells how many minutes are left", () => {
    const [one] = dueReminders({ settings: settings(), customers: [ann], claims: [annClaim()] }, at("08:38"), 0);
    expect(one.minutesLeft).toBe(22);
    expect(one.customer.id).toBe("c-ann");
  });
});

describe("dueReminders: who", () => {
  it("reminds only a confirmed booking", () => {
    expect(due(at("08:40"), { claims: [annClaim({ status: "submitted" })] })).toEqual([]);
    expect(due(at("08:40"), { claims: [annClaim({ status: "held", hold_until: iso("23:00") })] })).toEqual([]);
    expect(due(at("08:40"), { claims: [annClaim({ status: "cancelled" })] })).toEqual([]);
  });

  it("leaves out someone who is already at the booth, was marked no-show, or was withdrawn", () => {
    for (const field of ["arrived_at", "started_at", "done_at", "no_show_at", "cancelled_at"] as const) {
      expect(due(at("08:40"), { customers: [{ ...ann, [field]: iso("08:35") }] }), field).toEqual([]);
    }
  });

  it("leaves out someone with no usable email address", () => {
    expect(due(at("08:40"), { customers: [{ ...ann, email: "", photo_email: "" }] })).toEqual([]);
    expect(due(at("08:40"), { customers: [{ ...ann, email: "", photo_email: "not an email" }] })).toEqual([]);
  });

  it("reminds for the slot the customer has now, not one they moved away from", () => {
    const moved = [annClaim({ status: "released" }), annClaim({ row: 3, claim_id: "b-ann-2", time: "10:00" })];
    expect(due(at("08:40"), { claims: moved })).toEqual([]);
    expect(due(at("09:40"), { claims: moved })).toEqual(["b-ann-2"]);
  });

  it("sends none for a booking made or confirmed with less than the reminder time to go", () => {
    // approved at 08:45 for 09:00: they were told a moment ago
    expect(due(at("08:50"), { claims: [annClaim({ decided_at: iso("08:45") })] })).toEqual([]);
    // staff moved them to 09:00 at 08:40
    expect(due(at("08:50"), { claims: [annClaim({ claimed_at: iso("08:40") })] })).toEqual([]);
    // approved at 08:10, before any reminder could have gone: reminded as usual
    expect(due(at("08:30"), { claims: [annClaim({ decided_at: iso("08:10") })] })).toEqual(["b-ann"]);
  });

  it("sends none for a booking confirmed after the earliest moment its reminder could have gone, whoever asks", () => {
    // The timer may send 45 minutes ahead. Approved at 08:18 for 09:00: they were told a moment ago.
    expect(REMINDER_SLACK_MINUTES).toBe(15);
    const claims = [annClaim({ decided_at: iso("08:18") })];
    expect(due(at("08:20"), { claims, slack: REMINDER_SLACK_MINUTES })).toEqual([]);
    expect(due(at("08:30"), { claims, slack: REMINDER_SLACK_MINUTES })).toEqual([]);
    expect(due(at("08:30"), { claims })).toEqual([]); // the staff screen's check agrees with the timer
  });

  it("reminds once when a customer's row was copied by hand", () => {
    expect(due(at("08:40"), { customers: [ann, { ...ann, row: 3 }] })).toEqual(["b-ann"]);
  });

  it("lists the soonest slot first", () => {
    const ben = makeCustomer({ id: "c-ben", row: 3, name: "Ben", email: "ben@example.com", photo_email: "" });
    const claims = [annClaim({ time: "09:15" }), annClaim({ row: 3, claim_id: "b-ben", customer_id: "c-ben", time: "09:00" })];
    expect(due(at("08:50"), { customers: [ann, ben], claims })).toEqual(["b-ben", "b-ann"]);
  });
});

describe("dueReminders: once", () => {
  it("never sends a second reminder after one went out, or was logged in email test mode", () => {
    expect(due(at("08:40"), { claims: [annClaim({ reminder_status: "sent", reminder_at: iso("08:30") })] })).toEqual([]);
    expect(due(at("08:40"), { claims: [annClaim({ reminder_status: "test", reminder_at: iso("08:30") })] })).toEqual([]);
  });

  it("tries a failed reminder again, but not straight away", () => {
    const failed = [annClaim({ reminder_status: "failed", reminder_at: iso("08:30") })];
    expect(due(at("08:30") + REMINDER_RETRY_MS - 1000, { claims: failed })).toEqual([]);
    expect(due(at("08:30") + REMINDER_RETRY_MS, { claims: failed })).toEqual(["b-ann"]);
  });

  it("never sends again a reminder that was begun and not finished: that email may have gone out", () => {
    const stuck = [annClaim({ reminder_status: "sending", reminder_at: iso("08:30") })];
    expect(due(at("08:31"), { claims: stuck })).toEqual([]);
    expect(due(at("08:30") + REMINDER_RETRY_MS, { claims: stuck })).toEqual([]);
    expect(due(at("08:50"), { claims: stuck })).toEqual([]);
  });

  it("treats anything else typed into the sheet as done, so nothing is sent by surprise", () => {
    expect(due(at("08:40"), { claims: [annClaim({ reminder_status: "told by phone" })] })).toEqual([]);
  });
});

describe("reminderStuck", () => {
  it("is false while a reminder is on its way", () => {
    expect(reminderStuck("sending", iso("08:30"), at("08:31"))).toBe(false);
  });
  it("is true when a reminder has been on its way for minutes: staff should not count on it", () => {
    expect(reminderStuck("sending", iso("08:30"), at("08:30") + REMINDER_RETRY_MS)).toBe(true);
    expect(reminderStuck(" Sending ", "", at("08:31"))).toBe(true); // no time noted at all
  });
  it("is false for every finished outcome and for no reminder", () => {
    for (const status of ["sent", "test", "failed", "", "told by phone"]) expect(reminderStuck(status, iso("08:30"), at("09:30"))).toBe(false);
  });
});

describe("reminderStatusOf", () => {
  it("reads the four known words, whatever the capitals or spaces", () => {
    expect(reminderStatusOf(" Sent ")).toBe("sent");
    expect(reminderStatusOf("FAILED")).toBe("failed");
    expect(reminderStatusOf("sending")).toBe("sending");
    expect(reminderStatusOf("test")).toBe("test");
  });
  it("reads an empty cell, or a booking not read back yet, as nothing sent", () => {
    expect(reminderStatusOf("")).toBe("");
    expect(reminderStatusOf(undefined)).toBe("");
  });
  it("reads any other text as sent, the safe side", () => {
    expect(reminderStatusOf("told by phone")).toBe("sent");
  });
});
