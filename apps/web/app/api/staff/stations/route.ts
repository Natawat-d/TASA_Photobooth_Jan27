import { readJson, route } from "@/lib/http";
import { addStation } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { stationCreateInput } from "@/lib/validate";
import { staffView } from "@/lib/view";

/**
 * Adds a station to the booth day. Body: { name, after? } where `after` is the id of the
 * station it follows (left out: at the end). Answers with the stations in use and the removed ones.
 */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const added = await addStation(stationCreateInput.parse(await readJson(request)), viewer.email);
  const view = staffView(await loadSnapshot(), Date.now());
  return Response.json({ id: added.id, stations: view.stations, stations_removed: view.stations_removed });
});
