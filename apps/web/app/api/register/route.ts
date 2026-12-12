import { readJson, route } from "@/lib/http";
import { register } from "@/lib/service";
import { apiViewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { detailsInput } from "@/lib/validate";
import { myView } from "@/lib/view";

/** Registers the signed-in account, or updates its details. */
export const POST = route(async (request: Request) => {
  const viewer = await apiViewer();
  const details = detailsInput.parse(await readJson(request));
  await register(viewer.email, details);
  return Response.json(myView(await loadSnapshot({ fresh: true }), viewer.email, Date.now()));
});
