import { route } from "@/lib/http";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { staffView } from "@/lib/view";

/** Everything the staff console shows: customers, slots and settings. */
export const GET = route(async (request: Request) => {
  const viewer = await apiStaff();
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  return Response.json({ ...staffView(await loadSnapshot({ fresh }), Date.now()), viewer: viewer.email });
});
