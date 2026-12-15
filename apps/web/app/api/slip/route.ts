import { HttpError, readJson, route } from "@/lib/http";
import { submitBagSlip, submitOrderSlip, submitSlip } from "@/lib/service";
import { apiWriter } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { findByEmail, myView } from "@/lib/view";

/**
 * Stores a payment slip. Body: { image: "data:image/jpeg;base64,…", for?: "order" | "bag" }.
 * Without `for` it is the deposit for the slot the student is holding; with "order" it pays what
 * they still owe for the order staff saved at the booth; with "bag", their bag drop-off.
 */
export const POST = route(async (request: Request) => {
  const viewer = await apiWriter();
  const body = (await readJson(request)) as { image?: unknown; for?: unknown };
  if (typeof body?.image !== "string") throw new HttpError(400, "invalid", "Please choose a picture of your payment slip.");
  const customer = findByEmail(await loadSnapshot(), viewer.email);
  if (!customer) throw new HttpError(409, "not_registered", "Please register before paying.");
  if (body.for === "order") await submitOrderSlip(customer.id, body.image);
  else if (body.for === "bag") await submitBagSlip(customer.id, body.image);
  else await submitSlip(customer.id, body.image);
  return Response.json(myView(await loadSnapshot(), viewer.email, Date.now()));
});
