import { readJson, route } from "@/lib/http";
import { addSaleToBill } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { billInput } from "@/lib/validate";

/** Puts a quick sale on a checked-in customer's bill. Body: { customer_id, minimal_frames, luxury_frames, extra_prints, external_prints, note }. */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const { customer_id, ...sale } = billInput.parse(await readJson(request));
  const { customer, added, owed } = await addSaleToBill(customer_id, sale, viewer.email);
  return Response.json({ added, owed, name: customer.name });
});
