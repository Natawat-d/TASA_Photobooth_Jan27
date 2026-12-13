import { after } from "next/server";
import { route } from "@/lib/http";
import { nudgeReminders } from "@/lib/reminderRun";
import { apiStaff, baseUrl } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { staffView } from "@/lib/view";

/** Everything the staff console shows: customers, slots and settings. */
export const GET = route(async (request: Request) => {
  const viewer = await apiStaff();
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  const view = staffView(await loadSnapshot({ fresh }), Date.now());
  // A second line behind the reminder timer: while a staff screen is open, due reminders go
  // out even if the timer is late or switched off. It runs after this reply has been sent,
  // at most once a minute, and costs no read of the sheet unless someone is due.
  const origin = baseUrl(request);
  after(() => nudgeReminders(origin));
  return Response.json({ ...view, viewer: viewer.email });
});
