import { readJson, route } from "@/lib/http";
import { setSlotOpen } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { slotOpenInput } from "@/lib/validate";

/** Opens or closes one slot for students (its `open` cell in the Slots tab). */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const { product, date, time, open } = slotOpenInput.parse(await readJson(request));
  await setSlotOpen({ product, date, time }, open, viewer.email);
  return Response.json({ ok: true });
});
