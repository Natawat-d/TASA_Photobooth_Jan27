import { HttpError, readJson, route } from "@/lib/http";
import { submitOrderSlip, submitSlip } from "@/lib/service";
import { serverLimiter } from "@/lib/staffLogin";
import { loadSnapshot } from "@/lib/store";
import { passView } from "@/lib/view";

/** How many slips a minute one pass may send. */
const SENDS_PER_MINUTE = 5;
const limiter = serverLimiter("pass-slip", { max: SENDS_PER_MINUTE, windowMs: 60_000 });

/**
 * The customer pays what is owed for their order from their pass (their guide at the booth):
 * the slip picture. The code in the address is the key, as for choosing props; there is no
 * sign-in. Body: { image: "data:image/jpeg;base64,…", for?: "deposit" }: with "deposit" it is the
 * slip for the deposit of the slot they hold. Answers with the pass as it now stands.
 */
export const POST = route(async (request: Request, { params }: { params: Promise<{ code: string }> }) => {
  const { code } = await params;
  const body = (await readJson(request)) as { image?: unknown; for?: unknown };
  if (typeof body?.image !== "string") throw new HttpError(400, "invalid", "Please choose a picture of your payment slip.");
  const seen = await loadSnapshot();
  const customer = code ? seen.customers.find((c) => c.pass_code === code) : undefined;
  if (!customer) throw new HttpError(404, "not_found", "This pass is not valid.");
  if (limiter.blocked(customer.id)) {
    throw new HttpError(429, "slow_down", "You are doing that too often. Please wait a minute, then try again.");
  }
  limiter.count(customer.id);
  // "deposit": the slip for the slot they hold; otherwise what is owed for the order.
  if (body.for === "deposit") await submitSlip(customer.id, body.image);
  else await submitOrderSlip(customer.id, body.image);
  const view = passView(await loadSnapshot(), code, Date.now());
  if (!view) throw new HttpError(404, "not_found", "This pass is not valid.");
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
});
