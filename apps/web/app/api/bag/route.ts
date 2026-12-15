import { HttpError, readJson, route } from "@/lib/http";
import { cancelOwnBag, requestBag } from "@/lib/service";
import { apiWriter, type Viewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { bagInput } from "@/lib/validate";
import { findByEmail, myView } from "@/lib/view";

async function customerOf(viewer: Viewer) {
  const customer = findByEmail(await loadSnapshot(), viewer.email);
  if (!customer) throw new HttpError(409, "not_registered", "Please register before leaving bags.");
  return customer;
}

/** The signed-in customer asks to leave bags. Body: { m_bags, l_bags, phone, agree: true }. They pay next. */
export const POST = route(async (request: Request) => {
  const viewer = await apiWriter();
  const { m_bags, l_bags, phone } = bagInput.parse(await readJson(request));
  await requestBag((await customerOf(viewer)).id, { m_bags, l_bags, phone });
  return Response.json(myView(await loadSnapshot(), viewer.email, Date.now()));
});

/** Cancels their drop-off, while it is not paid. */
export const DELETE = route(async () => {
  const viewer = await apiWriter();
  await cancelOwnBag((await customerOf(viewer)).id);
  return Response.json(myView(await loadSnapshot(), viewer.email, Date.now()));
});
