import { readJson, route } from "@/lib/http";
import { addStock } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { stockInput } from "@/lib/validate";

/** Adds stock received, or a correction. Body: { item, qty, note }. */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const move = await addStock(stockInput.parse(await readJson(request)), viewer.email);
  return Response.json({ move });
});
