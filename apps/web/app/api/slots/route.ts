import { route } from "@/lib/http";
import { apiViewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { findByEmail, slotsView } from "@/lib/view";

/** The booking grid: which slots are free. It never says who holds the others. */
export const GET = route(async () => {
  const viewer = await apiViewer();
  const snap = await loadSnapshot();
  return Response.json(slotsView(snap, findByEmail(snap, viewer.email)?.id ?? null, Date.now()));
});
