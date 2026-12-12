import { readJson, route } from "@/lib/http";
import { addWalkIn } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { walkInInput } from "@/lib/validate";
import { staffCustomer } from "@/lib/view";

/** Adds a customer who did not register on the site. */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const input = walkInInput.parse(await readJson(request));
  const customer = await addWalkIn(input, viewer.email);
  return Response.json({ customer: staffCustomer(await loadSnapshot({ fresh: true }), customer, Date.now()) });
});
