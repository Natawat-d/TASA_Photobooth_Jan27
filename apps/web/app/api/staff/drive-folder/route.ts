import { findCustomerFolder } from "@/lib/drive";
import { buildPhotoDraft } from "@/lib/email";
import { HttpError, route } from "@/lib/http";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";

/**
 * The photo-link email for one customer, ready to review: the draft text, plus the
 * customer's Drive folder if one with a matching name is found in the photos folder or in one
 * of its day folders ("15-12-2026").
 */
export const GET = route(async (request: Request) => {
  await apiStaff();
  const query = new URL(request.url).searchParams;
  const snap = await loadSnapshot();
  const customer = snap.customers.find((c) => c.id === query.get("customer_id"));
  if (!customer) throw new HttpError(404, "not_found", "That customer is not in the sheet.");

  const parentId = snap.settings.drive_parent_folder_id.trim();
  let folder: { name: string; link: string } | null = null;
  let problem = "";
  if (!parentId) {
    problem = "No photos folder is set yet (drive_parent_folder_id in the Settings tab).";
  } else {
    try {
      // The day they came (or the day of their slot) picks that day's folder ("16-12-2026").
      const day = customer.arrived_at.slice(0, 10) || (snap.claims.find((cl) => cl.customer_id === customer.id && cl.status === "confirmed")?.date ?? "");
      const found = await findCustomerFolder(parentId, customer.name, query.get("fresh") === "1", day);
      folder = found ? { name: found.name, link: found.link } : null;
    } catch (error) {
      console.error("drive lookup failed", error);
      problem = "The photos folder could not be read. Check that it is shared with the service account.";
    }
  }
  return Response.json({ folder, problem, draft: buildPhotoDraft(snap.settings, customer, folder?.link ?? null) });
});
