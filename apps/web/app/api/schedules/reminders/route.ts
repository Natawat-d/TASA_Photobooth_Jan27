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
 *
 * Keep the schedule on the quarter hours, where the slots are. The run for a slot 45 minutes
 * away then starts, however late, no later than 30 minutes before it. Off the quarter hours
 * (say at 10, 25, 40 and 55 past) a run that starts on time finds the slot 50 minutes away and
 * leaves it, and the next one may start only 20 minutes before the slot.
 */
export const POST = handleSchedule(async (run) => {
  const result = await runReminders(publicOrigin(), REMINDER_SLACK_MINUTES);
  console.log(`reminders (${run.name}, due at ${run.scheduledAt.toISOString()}): ${JSON.stringify(result)}`);
});
