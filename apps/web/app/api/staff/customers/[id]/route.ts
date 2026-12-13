import { HttpError, readJson, route } from "@/lib/http";
import { progress, saveOrder, setCancelled, setPhotosSent, updateDetails } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { detailsPatchInput, orderInput, progressInput } from "@/lib/validate";
import { staffCustomer } from "@/lib/view";

/**
 * Changes one customer. The body holds exactly one of:
 *   { progress: { action } }  arrive / start / done / no_show / undo
 *   { order: {…} }            what they bought at the booth and what they paid
 *   { details: {…} }          a correction to their details
 *   { cancelled: true|false } withdraw them, or bring them back
 *   { photos_sent: true|false } mark their photos as sent by hand, or take the mark off
 */
export const PATCH = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  const body = (await readJson(request)) as Record<string, unknown>;

  if (body.progress !== undefined) {
    await progress(id, progressInput.parse(body.progress).action, viewer.email);
  } else if (body.order !== undefined) {
    await saveOrder(id, orderInput.parse(body.order), viewer.email);
  } else if (body.details !== undefined) {
    await updateDetails(id, detailsPatchInput.parse(body.details));
  } else if (typeof body.cancelled === "boolean") {
    await setCancelled(id, body.cancelled, viewer.email);
  } else if (typeof body.photos_sent === "boolean") {
    await setPhotosSent(id, body.photos_sent, viewer.email);
  } else {
    throw new HttpError(400, "invalid", "Nothing to change.");
  }

  const snap = await loadSnapshot();
  const customer = snap.customers.find((c) => c.id === id);
  if (!customer) throw new HttpError(404, "not_found", "That customer is not in the sheet.");
  return Response.json({ customer: staffCustomer(snap, customer, Date.now()) });
});
