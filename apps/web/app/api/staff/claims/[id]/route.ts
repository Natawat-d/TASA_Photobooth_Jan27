import { buildConfirmEmail, buildRejectEmail, sendMail, type Mail } from "@/lib/email";
import { readJson, route } from "@/lib/http";
import { approveClaim, cancelClaim, noticeFor, recordEmailOutcome, rejectClaim } from "@/lib/service";
import { apiStaff, baseUrl } from "@/lib/session";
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

/**
 * Sends the email and notes on the booking's row how it went, so a failure is still in front
 * of staff after this reply has left the screen. If the note cannot be written, the reply goes
 * out all the same: the decision and what happened to the email matter more than the note.
 */
async function notifyAndRecord(claimId: string, mail: Mail): Promise<EmailOutcome> {
  const email = await notify(mail);
  try {
    await recordEmailOutcome(claimId, email.sent ? "sent" : email.dry_run ? "test" : "failed");
  } catch (error) {
    console.error("email outcome not recorded", error);
  }
  return email;
}

/** Approves or rejects a payment slip, cancels a booking, or sends the email about a booking again. */
export const POST = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const viewer = await apiStaff();
  const { id } = await params;
  const decision = claimDecisionInput.parse(await readJson(request));
  const origin = baseUrl(request);

  if (decision.action === "approve") {
    const { claim, customer, settings } = await approveClaim(id, viewer.email);
    return Response.json({ ok: true, email: await notifyAndRecord(id, buildConfirmEmail(settings, customer, claim, origin)) });
  }
  if (decision.action === "reject") {
    const { claim, customer, settings } = await rejectClaim(id, decision.reason, viewer.email);
    return Response.json({ ok: true, email: await notifyAndRecord(id, buildRejectEmail(settings, customer, claim, decision.reason, origin)) });
  }
  if (decision.action === "notify") {
    const { kind, claim, customer, settings } = await noticeFor(id);
    const mail =
      kind === "confirm"
        ? buildConfirmEmail(settings, customer, claim, origin)
        : buildRejectEmail(settings, customer, claim, claim.reject_reason, origin);
    return Response.json({ ok: true, email: await notifyAndRecord(id, mail) });
  }
  await cancelClaim(id, viewer.email);
  return Response.json({ ok: true, email: null });
});
