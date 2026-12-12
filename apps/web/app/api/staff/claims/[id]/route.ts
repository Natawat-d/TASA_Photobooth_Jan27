import { buildConfirmEmail, buildRejectEmail, sendMail, type Mail } from "@/lib/email";
import { readJson, route } from "@/lib/http";
import { approveClaim, cancelClaim, rejectClaim } from "@/lib/service";
import { apiStaff, baseUrl } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { claimDecisionInput } from "@/lib/validate";

type EmailOutcome = { sent: boolean; dry_run: boolean; to: string; error: string };

/** The decision is already saved when the email goes out, so a failed email is reported, not thrown. */
async function notify(mail: Mail): Promise<EmailOutcome> {
  try {
    const result = await sendMail(mail);
    return { sent: result.sent, dry_run: result.dryRun, to: mail.to, error: "" };
  } catch (error) {
    console.error("email failed", error);
    return { sent: false, dry_run: false, to: mail.to, error: "The email could not be sent. Please tell the customer yourself." };
  }
}

/** Approves or rejects a payment slip, or cancels a booking. */
export const POST = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  const decision = claimDecisionInput.parse(await readJson(request));
  const origin = baseUrl(request);

  if (decision.action === "approve") {
    const { claim, customer } = await approveClaim(id, viewer.email);
    const { settings } = await loadSnapshot();
    return Response.json({ ok: true, email: await notify(buildConfirmEmail(settings, customer, claim, origin)) });
  }
  if (decision.action === "reject") {
    const { claim, customer } = await rejectClaim(id, decision.reason, viewer.email);
    const { settings } = await loadSnapshot();
    return Response.json({ ok: true, email: await notify(buildRejectEmail(settings, customer, claim, decision.reason, origin)) });
  }
  await cancelClaim(id, viewer.email);
  return Response.json({ ok: true, email: null });
});
