// Sends the reminder emails that are due. Two things call it: the timer (a Vercel schedule,
// see app/api/schedules/reminders) and, as a second line, the staff console while it is open.

import { buildReminderEmail, sendMail } from "./email";
import { dueReminders } from "./reminders";
import { loadSnapshot, patchClaim } from "./store";
import { nowIso } from "./time";

export type ReminderRun = { due: number; sent: number; test: number; failed: number };

/** One run sends at most this many, so it always ends well inside the time a function may run. */
export const MAX_REMINDERS_PER_RUN = 10;
/** A run that has taken this long starts no further email; the next run carries on. */
const RUN_BUDGET_MS = 40_000;
/** The staff console asks every few seconds from every open screen; one look a minute is enough. */
const NUDGE_EVERY_MS = 60_000;

// On `globalThis` for the reason given in store.ts: pages and API routes each load their own
// copy of this file, and both must see the same run in progress.
type RunState = { running: Promise<ReminderRun> | null; slackMinutes: number; lastNudgeAt: number };
const STATE_KEY = Symbol.for("tasa.photobooth.reminders.v2");
const shared = globalThis as { [STATE_KEY]?: RunState };
const state: RunState = (shared[STATE_KEY] ??= { running: null, slackMinutes: 0, lastNudgeAt: 0 });

/**
 * Sends every reminder that is due and notes each on its booking row. `origin` is the site's
 * address, for the pass link. `slackMinutes` is how late the caller's timer may run (see
 * `dueReminders`). One run at a time on a server: a call made while one is under way gets
 * that run's result, unless it needs to look further ahead than that run does (the timer
 * arriving during a staff screen's check): then it waits for the run and looks for itself.
 */
export function runReminders(origin: string, slackMinutes = 0): Promise<ReminderRun> {
  const underWay = state.running;
  if (underWay) {
    if (state.slackMinutes >= slackMinutes) return underWay;
    const lookAgain = () => runReminders(origin, slackMinutes);
    return underWay.then(lookAgain, lookAgain);
  }
  const run = send(origin, slackMinutes).finally(() => {
    if (state.running === run) state.running = null;
  });
  state.running = run;
  state.slackMinutes = slackMinutes;
  return run;
}

async function send(origin: string, slackMinutes: number): Promise<ReminderRun> {
  const out: ReminderRun = { due: 0, sent: 0, test: 0, failed: 0 };
  // A look at the remembered copy first: when nobody is due, this costs no read of the sheet.
  if (dueReminders(await loadSnapshot(), Date.now(), slackMinutes).length === 0) return out;

  // Someone is due. Read the sheet itself, so a reminder another server has sent is seen.
  const snap = await loadSnapshot({ fresh: true });
  const due = dueReminders(snap, Date.now(), slackMinutes).slice(0, MAX_REMINDERS_PER_RUN);
  out.due = due.length;

  const startedAt = Date.now();
  for (const [i, listed] of due.entries()) {
    if (Date.now() - startedAt >= RUN_BUDGET_MS) break;
    // Look again just before each email: the earlier ones took time, and meanwhile another
    // server may have sent this one, or staff may have moved or checked in the customer.
    let current = snap;
    let again: (typeof due)[number] | undefined = listed;
    if (i > 0) {
      try {
        current = await loadSnapshot({ fresh: true });
      } catch (error) {
        console.error("reminder run stopped: the sheet could not be read", error);
        break;
      }
      again = dueReminders(current, Date.now(), slackMinutes).find((d) => d.claim.claim_id === listed.claim.claim_id);
    }
    if (!again) continue;
    const { claim, customer, minutesLeft } = again;

    // Noted before the email leaves: another server that looks now will leave this one alone.
    // If the note cannot be written, nothing is sent, or it would be sent again on every run.
    try {
      await patchClaim(claim.claim_id, { reminder_status: "sending", reminder_at: nowIso() }, current);
    } catch (error) {
      console.error("reminder not sent: the booking could not be noted", claim.claim_id, error);
      out.failed++;
      continue;
    }

    let outcome: "sent" | "test" | "failed";
    try {
      const result = await sendMail(buildReminderEmail(current.settings, customer, claim, origin, minutesLeft));
      outcome = result.sent ? "sent" : "test";
    } catch (error) {
      console.error("reminder email failed", claim.claim_id, error);
      outcome = "failed";
    }
    out[outcome]++;

    try {
      await patchClaim(claim.claim_id, { reminder_status: outcome, reminder_at: nowIso() });
    } catch (error) {
      // The row still says "sending". It is not sent again; staff see that it is unsure
      // (see `reminderStuck` in reminders.ts).
      console.error("reminder outcome not noted", claim.claim_id, error);
    }
  }
  return out;
}

/**
 * The second line behind the timer: called whenever a staff screen loads its data. Looks for
 * due reminders at most once a minute and never fails the caller. Returns null when it did
 * not look this time.
 */
export function nudgeReminders(origin: string): Promise<void> | null {
  const now = Date.now();
  if (now - state.lastNudgeAt < NUDGE_EVERY_MS) return null;
  state.lastNudgeAt = now;
  return runReminders(origin).then(
    () => undefined,
    (error) => console.error("reminder check failed", error),
  );
}
