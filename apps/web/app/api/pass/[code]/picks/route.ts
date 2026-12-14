import { HttpError, readJson, route } from "@/lib/http";
import { canPickSelf, setPicks } from "@/lib/service";
import { serverLimiter } from "@/lib/staffLogin";
import { loadSnapshot } from "@/lib/store";
import { picksInput } from "@/lib/validate";
import { passView } from "@/lib/view";

/** How many times a minute the choices on one pass may be saved. */
const SAVES_PER_MINUTE = 10;
const limiter = serverLimiter("pass-picks", { max: SAVES_PER_MINUTE, windowMs: 60_000 });

/**
 * The customer saves their props and poses from their own pass. The code in the address is
 * the key; there is no sign-in. Body: { picks: [choice ids] }.
 *
 * Saving reads the sheet afresh, and Google allows about 60 reads a minute for everyone. So a
 * code that is not a pass, a pass that may not choose now, and a pass saving in a loop are all
 * refused from the remembered copy of the sheet, before anything is read.
 */
export const POST = route(async (request: Request, { params }: { params: Promise<{ code: string }> }) => {
  const { code } = await params;
  const { picks } = picksInput.parse(await readJson(request));
  const seen = await loadSnapshot();
  const customer = code ? seen.customers.find((c) => c.pass_code === code) : undefined;
  if (!customer) throw new HttpError(404, "not_found", "This pass is not valid.");
  if (!canPickSelf(seen, customer)) {
    throw new HttpError(409, "locked", "Your choices cannot be changed here now. Please tell the TASA staff at the booth.");
  }
  if (limiter.blocked(customer.id)) {
    throw new HttpError(429, "slow_down", "You are doing that too often. Please wait a minute, then try again.");
  }
  limiter.count(customer.id);
  await setPicks(customer.id, picks, { self: true });
  const view = passView(await loadSnapshot(), code, Date.now());
  if (!view) throw new HttpError(404, "not_found", "This pass is not valid.");
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
});
