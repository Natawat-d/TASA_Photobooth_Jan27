import { buildPhotoDraft } from "@/lib/email";
import { HttpError, route } from "@/lib/http";
import { photoFolderOf } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";

/**
 * The photo-link email for one customer, ready to review: the draft text, plus the
 * customer's Drive folder: the one made at check-in, or else one whose name matches, found in
 * the photos folder or in one of its day folders ("15-12-2026").
 */
export const GET = route(async (request: Request) => {
  await apiStaff();
  const query = new URL(request.url).searchParams;
  const snap = await loadSnapshot();
  const customer = snap.customers.find((c) => c.id === query.get("customer_id"));
  if (!customer) throw new HttpError(404, "not_found", "That customer is not in the sheet.");
  const { folder, problem } = await photoFolderOf(snap, customer, query.get("fresh") === "1");
  return Response.json({ folder, problem, draft: buildPhotoDraft(snap.settings, customer, folder?.link ?? null) });
});
