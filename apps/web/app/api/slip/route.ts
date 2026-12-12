import { HttpError, readJson, route } from "@/lib/http";
import { submitSlip } from "@/lib/service";
import { apiViewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { findByEmail, myView } from "@/lib/view";

/** Stores the payment slip for the slot the student is holding. Body: { image: "data:image/jpeg;base64,…" } */
export const POST = route(async (request: Request) => {
  const viewer = await apiViewer();
  const body = (await readJson(request)) as { image?: unknown };
  if (typeof body?.image !== "string") throw new HttpError(400, "invalid", "Please choose a picture of your payment slip.");
  const customer = findByEmail(await loadSnapshot(), viewer.email);
  if (!customer) throw new HttpError(409, "not_registered", "Please register before paying.");
  await submitSlip(customer.id, body.image);
  return Response.json(myView(await loadSnapshot({ fresh: true }), viewer.email, Date.now()));
});
