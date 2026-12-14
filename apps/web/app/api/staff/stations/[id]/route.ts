import { readJson, route } from "@/lib/http";
import { updateStation } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { stationPatchInput } from "@/lib/validate";
import { staffView } from "@/lib/view";

/**
 * Changes one station. Body, one of: { name } a new name, { move: "up" | "down" } one place
 * in the order, { active: false } removed, { active: true } brought back. Answers with the
 * stations in use and the removed ones.
 */
export const PATCH = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  await updateStation(id, stationPatchInput.parse(await readJson(request)), viewer.email);
  const view = staffView(await loadSnapshot(), Date.now());
  return Response.json({ stations: view.stations, stations_removed: view.stations_removed });
});
