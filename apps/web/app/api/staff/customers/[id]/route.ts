import { after } from "next/server";
import { HttpError, readJson, route } from "@/lib/http";
import { decideOrderSlip, makePhotoFolder, moveCustomer, nextRound, progress, setTestAccount, saveOrder, setCancelled, setPhotosSent, setPicks, updateDetails } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { detailsPatchInput, moveInput, orderInput, orderSlipInput, picksInput, progressInput, sessionInput } from "@/lib/validate";
import { staffCustomer } from "@/lib/view";
import type { Snapshot } from "@/lib/store";
import type { Customer } from "@/lib/types";

/**
 * Once someone is checked in, their photos folder is made in Google Drive after the reply is
 * sent, so the desk never waits for Drive, and a Drive problem never stops a check-in. Someone
 * checked in whose folder could not be made then gets it at the next press on their card.
 * Nothing happens while no photos folder is set, or outside a web request (a script).
 */
function photoFolderLater(snap: Snapshot, c: Customer | undefined): void {
  if (!c || !c.arrived_at || c.photo_folder_id || !snap.settings.drive_parent_folder_id.trim()) return;
  const make = async () => {
    try {
      await makePhotoFolder(c.id);
    } catch (error) {
      console.error("photo folder not made", c.id, error);
    }
  };
  try {
    after(make);
  } catch {
    // not in a request: no folder now; the next step pressed in the site makes it
  }
}

/**
 * Changes one customer. The body holds exactly one of:
 *   { progress: { action } }  arrive / start / done / no_show / undo / reset (back to before check-in)
 *   { next_round: true, product? } start this person's next round, of the kind chosen (studio
 *                             or outdoor; left out: studio); the reply's `customer` is the new
 *                             round, and `previous` is this one
 *   { order: {…} }            what they bought at the booth and what they paid
 *   { order_slip: { action, slip_id, reason? } }  approve or reject their slip for the rest of the order
 *   { details: {…} }          a correction to their details
 *   { cancelled: true|false } withdraw them, or bring them back
 *   { test: true|false }      mark the person (every session) as a test account, or not
 *   { photos_sent: true|false } mark their photos as sent by hand, or take the mark off
 *   { picks: [choice ids], advance? }  the props and poses chosen for their shoot (an empty
 *                             list: none); with `advance`, they are also sent on from the props station
 *   { move: "next" | "back", from } send them on to the next station, or back one; `from`
 *                              is the station the button was on
 */
export const PATCH = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  const body = (await readJson(request)) as Record<string, unknown>;

  if (body.next_round === true) {
    const added = await nextRound(id, viewer.email, { product: sessionInput.parse({ product: body.product ?? undefined }).product });
    const snap = await loadSnapshot();
    const before = snap.customers.find((c) => c.id === id);
    const now = snap.customers.find((c) => c.id === added.id) ?? added;
    photoFolderLater(snap, now);
    return Response.json({
      customer: staffCustomer(snap, now, Date.now()),
      previous: before ? staffCustomer(snap, before, Date.now()) : null,
    });
  }
  if (body.progress !== undefined) {
    await progress(id, progressInput.parse(body.progress).action, viewer.email);
  } else if (body.order !== undefined) {
    await saveOrder(id, orderInput.parse(body.order), viewer.email);
  } else if (body.order_slip !== undefined) {
    const input = orderSlipInput.parse(body.order_slip);
    await decideOrderSlip(id, input.slip_id, input.action, input.action === "reject" ? input.reason : "", viewer.email);
  } else if (body.details !== undefined) {
    await updateDetails(id, detailsPatchInput.parse(body.details));
  } else if (typeof body.test === "boolean") {
    await setTestAccount(id, body.test, viewer.email);
  } else if (typeof body.cancelled === "boolean") {
    await setCancelled(id, body.cancelled, viewer.email);
  } else if (typeof body.photos_sent === "boolean") {
    await setPhotosSent(id, body.photos_sent, viewer.email);
  } else if (body.picks !== undefined) {
    const input = picksInput.parse({ picks: body.picks, advance: body.advance });
    await setPicks(id, input.picks, { self: false, advance: input.advance });
  } else if (body.move !== undefined) {
    const input = moveInput.parse({ to: body.move, from: body.from });
    await moveCustomer(id, input.to, viewer.email, input.from);
  } else {
    throw new HttpError(400, "invalid", "Nothing to change.");
  }

  const snap = await loadSnapshot();
  const customer = snap.customers.find((c) => c.id === id);
  if (!customer) throw new HttpError(404, "not_found", "That customer is not in the sheet.");
  photoFolderLater(snap, customer);
  return Response.json({ customer: staffCustomer(snap, customer, Date.now()) });
});
