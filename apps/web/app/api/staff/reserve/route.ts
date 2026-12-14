import { HttpError, readJson, route } from "@/lib/http";
import { staffReserve } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { reserveInput } from "@/lib/validate";

const REFUSALS: Record<string, string> = {
  taken: "That slot already belongs to someone else.",
  closed: "That slot is not in the Slots tab.",
  locked: "This customer's slot is locked.",
  superseded: "Another change for this customer was saved at the same moment. Please check the schedule.",
};

/** Puts a customer into a slot, or moves them. With confirm, the slot counts as paid. */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const input = reserveInput.parse(await readJson(request));
  const result = await staffReserve(input.customer_id, input.date, input.time, viewer.email, input.confirm, input.product);
  if (!result.ok) throw new HttpError(409, result.reason, REFUSALS[result.reason]);
  return Response.json({ ok: true });
});
