import { HttpError, route } from "@/lib/http";
import { loadSnapshot } from "@/lib/store";
import { passView } from "@/lib/view";

/** Live status for a QR pass. The code in the address is the key; there is no sign-in. */
export const GET = route(async (_request: Request, { params }: { params: Promise<{ code: string }> }) => {
  const { code } = await params;
  const view = passView(await loadSnapshot(), code, Date.now());
  if (!view) throw new HttpError(404, "not_found", "This pass is not valid.");
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
});
