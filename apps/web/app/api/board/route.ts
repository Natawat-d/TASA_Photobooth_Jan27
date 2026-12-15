import { boardView } from "@/lib/board";
import { route } from "@/lib/http";
import { loadSnapshot } from "@/lib/store";

/**
 * The live queue board, for anyone: queue numbers and stations, nothing that names a person
 * (see `boardView`). Every screen showing the board asks every few seconds, so the answer may
 * be kept for about four seconds between here and the browsers: however many people watch, the sheet
 * is read no more often than for one.
 */
export const GET = route(async () => {
  return Response.json(boardView(await loadSnapshot(), Date.now()), {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=4, stale-while-revalidate=4" },
  });
});
