import { readJson, route } from "@/lib/http";
import { addChoice } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { choiceCreateInput } from "@/lib/validate";
import { staffView } from "@/lib/view";

/**
 * Adds a prop or a pose. Body: { kind: "prop" | "pose", name, image? } where `image` is a
 * JPEG data URL. Answers with the whole list, hidden ones included.
 */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const input = choiceCreateInput.parse(await readJson(request));
  const added = await addChoice(input, viewer.email);
  return Response.json({ id: added.id, choices: staffView(await loadSnapshot(), Date.now()).choices });
});
