import { readJson, route } from "@/lib/http";
import { recordSale } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { saleInput } from "@/lib/validate";

/** Records a quick sale. Body: { minimal_frames, luxury_frames, extra_prints, external_prints, method, note }. */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const sale = await recordSale(saleInput.parse(await readJson(request)), viewer.email);
  return Response.json({ sale });
});
