import { readJson, route } from "@/lib/http";
import { updateChoice } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { choicePatchInput } from "@/lib/validate";
import { staffView } from "@/lib/view";

/**
 * Changes a prop or pose. Body: any of { name, active, image }: a new name, hidden (false)
 * or shown (true), a new picture as a JPEG data URL. Answers with the whole list.
 */
export const PATCH = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  await updateChoice(id, choicePatchInput.parse(await readJson(request)), viewer.email);
  return Response.json({ choices: staffView(await loadSnapshot(), Date.now()).choices });
});
