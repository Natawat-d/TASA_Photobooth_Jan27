import { HttpError, readJson, route } from "@/lib/http";
import { bookSlot, releaseSlot } from "@/lib/service";
import { apiWriter, type Viewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { slotInput } from "@/lib/validate";
import { findByEmail, myView } from "@/lib/view";

const REFUSALS = {
  taken: "Sorry, someone just took that slot. Please pick another one.",
  closed: "That slot is not open for booking.",
  locked: "Your slot is already confirmed. Please contact TASA if you need to change it.",
  paid_other: "You have already sent a slip for the other session, and its deposit is not the same. Please contact TASA to change session.",
  superseded: "You picked another slot at the same moment. Please check your booking.",
} as const;

async function customerOf(viewer: Viewer) {
  const customer = findByEmail(await loadSnapshot(), viewer.email);
  if (!customer) throw new HttpError(409, "not_registered", "Please register before booking a slot.");
  return customer;
}

/** Holds a slot for the signed-in student while they pay the deposit. */
export const POST = route(async (request: Request) => {
  const viewer = await apiWriter();
  const { date, time, product } = slotInput.parse(await readJson(request));
  const customer = await customerOf(viewer);
  const result = await bookSlot(customer.id, date, time, viewer.email, { product });
  if (!result.ok) throw new HttpError(409, result.reason, REFUSALS[result.reason]);
  return Response.json(myView(await loadSnapshot(), viewer.email, Date.now()));
});

/** Gives the slot back (only before it is confirmed). */
export const DELETE = route(async () => {
  const viewer = await apiWriter();
  const customer = await customerOf(viewer);
  await releaseSlot(customer.id, viewer.email);
  return Response.json(myView(await loadSnapshot(), viewer.email, Date.now()));
});
