import { readJson, route } from "@/lib/http";
import { bagAction } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { bagActionInput } from "@/lib/validate";

/**
 * Staff work on one bag drop-off. Body: { action, slip_id?, reason?, photo? }:
 *   approve / reject  the slip they looked at (`slip_id`); a rejection needs a reason
 *   cash              paid in cash at the desk
 *   received          the bags are left with staff now; `photo`, a JPEG of them, if staff took one
 *   photo             add or change the picture of the bags while they are here
 *   returned          the bags are given back now
 *   cancel            cancel it (money already taken is given back by hand)
 */
export const PATCH = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  const bag = await bagAction(id, bagActionInput.parse(await readJson(request)), viewer.email);
  return Response.json({ bag });
});
