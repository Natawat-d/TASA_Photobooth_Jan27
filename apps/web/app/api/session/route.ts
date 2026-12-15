import { readJson, route } from "@/lib/http";
import { startOwnRound } from "@/lib/service";
import { apiWriter } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { sessionInput } from "@/lib/validate";
import { myView } from "@/lib/view";

/**
 * The signed-in customer books another session: allowed once their latest session is done and
 * paid. Body: { product: "studio" | "outdoor" }, the kind they chose. It does not check them in;
 * their page then offers a time slot of that kind.
 */
export const POST = route(async (request: Request) => {
  const viewer = await apiWriter();
  const { product } = sessionInput.parse(await readJson(request).catch(() => ({})));
  await startOwnRound(viewer.email, product);
  return Response.json(myView(await loadSnapshot(), viewer.email, Date.now()));
});
