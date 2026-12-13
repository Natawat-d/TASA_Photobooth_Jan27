import { handleSchedule } from "@vercel/schedules";
import { publicOrigin } from "@/lib/env";
import { runReminders } from "@/lib/reminderRun";
import { REMINDER_SLACK_MINUTES } from "@/lib/reminders";

// Sending a handful of emails through Gmail can take a while.
export const maxDuration = 60;

/**
 * Run by the "reminders" schedule in vercel.json. On Vercel this function has no public
 * address: only Vercel's scheduler can call it. `handleSchedule` answers 400 to anything
 * that is not a scheduled run.
 *
 * On Vercel's Hobby plan a schedule runs at most every 15 minutes and may start up to 15
 * minutes after its time. So reminders are let out that much early (REMINDER_SLACK_MINUTES):
 * they arrive between `reminder_minutes` and 15 minutes more before the slot, instead of late.
 * The schedule runs at 10, 25, 40 and 55 past the hour: with slots on the quarter hours, a
 * run that starts on time then sends 35 minutes ahead.
 */
export const POST = handleSchedule(async (run) => {
  const result = await runReminders(publicOrigin(), REMINDER_SLACK_MINUTES);
  console.log(`reminders (${run.name}, due at ${run.scheduledAt.toISOString()}): ${JSON.stringify(result)}`);
});
