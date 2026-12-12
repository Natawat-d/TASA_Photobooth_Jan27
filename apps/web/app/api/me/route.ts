import { route } from "@/lib/http";
import { apiViewer, isStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { myView } from "@/lib/view";

/** The signed-in person's own record, slot and status. */
export const GET = route(async () => {
  const viewer = await apiViewer();
  const snap = await loadSnapshot();
  return Response.json({ ...myView(snap, viewer.email, Date.now()), is_staff: await isStaff(viewer.email) });
});
