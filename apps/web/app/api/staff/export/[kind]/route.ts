import { buildExport } from "@/lib/export";
import { HttpError, route } from "@/lib/http";
import { apiStaff } from "@/lib/session";
import { loadSnapshot, readLog } from "@/lib/store";

/**
 * Staff only: one kind of record as a CSV file that opens in Excel (orders, bookings,
 * quick_sales, stock, bags, log). Read fresh from the sheet, so the file is what the sheet holds now.
 */
export const GET = route(async (_request: Request, { params }: { params: Promise<{ kind: string }> }) => {
  await apiStaff();
  const { kind } = await params;
  const out = buildExport(kind, await loadSnapshot({ fresh: true }), Date.now(), kind === "log" ? await readLog() : []);
  if (!out) throw new HttpError(404, "not_found", "There is no such download.");
  return new Response(out.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${out.filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
