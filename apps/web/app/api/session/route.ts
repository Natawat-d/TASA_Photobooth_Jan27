import { route } from "@/lib/http";
import { startOwnRound } from "@/lib/service";
import { apiWriter } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { myView } from "@/lib/view";

/**
 * The signed-in customer books another session: allowed once their latest session is done and
 * paid. It does not check them in; their page then offers a time slot for it.
 */
export const POST = route(async () => {
  const viewer = await apiWriter();
  await startOwnRound(viewer.email);
  return Response.json(myView(await loadSnapshot(), viewer.email, Date.now()));
});
