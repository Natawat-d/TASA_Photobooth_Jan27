import { HttpError, readJson, route } from "@/lib/http";
import { voidSale } from "@/lib/service";
import { apiStaff } from "@/lib/session";

/** Voids a quick sale made by mistake. Body: { action: "void" }. */
export const POST = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  const body = (await readJson(request)) as { action?: unknown };
  if (body?.action !== "void") throw new HttpError(400, "invalid", "Nothing to change.");
  await voidSale(id, viewer.email);
  return Response.json({ ok: true });
});
