import { HttpError, route } from "@/lib/http";
import { apiStaff } from "@/lib/session";
import { readSlip } from "@/lib/store";

/** The picture of a payment slip, read back out of the sheet. Staff only. */
export const GET = route(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  await apiStaff();
  const { id } = await params;
  const bytes = await readSlip(id);
  if (!bytes) throw new HttpError(404, "not_found", "That slip is not in the sheet.");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
