import { DRIVE_LINK_PLACEHOLDER, sendMail } from "@/lib/email";
import { HttpError, readJson, route } from "@/lib/http";
import { markPhotoEmailSent } from "@/lib/service";
import { apiStaff } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { emailInput } from "@/lib/validate";
import { staffCustomer } from "@/lib/view";

/** Sends the photo-link email staff reviewed, and records that it went out. */
export const POST = route(async (request: Request) => {
  const viewer = await apiStaff();
  const input = emailInput.parse(await readJson(request));
  if (input.body.includes(DRIVE_LINK_PLACEHOLDER)) {
    throw new HttpError(400, "no_link", `Replace ${DRIVE_LINK_PLACEHOLDER} with the customer's Drive link before sending.`);
  }
  const before = await loadSnapshot();
  if (!before.customers.some((c) => c.id === input.customer_id)) {
    throw new HttpError(404, "not_found", "That customer is not in the sheet.");
  }

  let result: { sent: boolean; dryRun: boolean };
  try {
    result = await sendMail({ to: input.to, subject: input.subject, text: input.body });
  } catch (error) {
    console.error("photo email failed", error);
    throw new HttpError(502, "email_failed", "The email could not be sent. Nothing was recorded; please try again.");
  }
  if (result.sent) await markPhotoEmailSent(input.customer_id, viewer.email);

  const snap = await loadSnapshot({ fresh: true });
  const customer = snap.customers.find((c) => c.id === input.customer_id)!;
  return Response.json({ sent: result.sent, dry_run: result.dryRun, customer: staffCustomer(snap, customer, Date.now()) });
});
