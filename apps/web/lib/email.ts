import nodemailer from "nodemailer";
import { emailDryRun, requireEnv } from "./env";
import { fillTemplate } from "./settings";
import { formatDay, formatTime } from "./time";
import type { Claim, Customer, Settings } from "./types";

/** `to` is one address, or several separated by commas. */
export type Mail = { to: string; subject: string; text: string };

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
export const isEmail = (value: string): boolean => EMAIL_RE.test(value.trim());

export const MAX_RECIPIENTS = 5;

/**
 * Where a customer's emails go: the address they asked for photos to be sent to, and the
 * Google account they signed in with. The second one is known to be real, so a typing
 * mistake in the first does not leave them without the email.
 */
export function recipientsOf(customer: Pick<Customer, "photo_email" | "email">): string[] {
  const out: string[] = [];
  for (const raw of [customer.photo_email, customer.email]) {
    const address = (raw ?? "").trim().toLowerCase();
    if (isEmail(address) && !out.includes(address)) out.push(address);
  }
  return out;
}

/** Reads a typed list of addresses ("a@x.com, b@y.com"). Throws a readable message if one is wrong. */
export function parseRecipients(input: string): string[] {
  const out: string[] = [];
  for (const part of input.split(/[\s,;]+/)) {
    const address = part.trim().toLowerCase();
    if (!address) continue;
    if (!isEmail(address)) throw new Error(`"${part.trim()}" is not an email address.`);
    if (!out.includes(address)) out.push(address);
  }
  if (out.length === 0) throw new Error("Please enter an email address.");
  if (out.length > MAX_RECIPIENTS) throw new Error(`Please enter at most ${MAX_RECIPIENTS} email addresses.`);
  return out;
}

const toLine = (customer: Pick<Customer, "photo_email" | "email">) => recipientsOf(customer).join(", ");

function values(settings: Settings, customer: Customer, claim: Claim, baseUrl: string) {
  return {
    name: customer.name,
    day: formatDay(claim.date),
    time: formatTime(claim.time),
    late_minutes: settings.late_minutes,
    reject_hold_hours: settings.reject_hold_hours,
    pass_link: `${baseUrl}/pass/${customer.pass_code}`,
    status_link: `${baseUrl}/me`,
  };
}

/** Sent when staff approve a slip. */
export function buildConfirmEmail(settings: Settings, customer: Customer, claim: Claim, baseUrl: string): Mail {
  const v = values(settings, customer, claim, baseUrl);
  return {
    to: toLine(customer),
    subject: fillTemplate(settings.email_confirm_subject, v),
    text: fillTemplate(settings.email_confirm_body, v),
  };
}

/** Sent when staff reject a slip. */
export function buildRejectEmail(
  settings: Settings,
  customer: Customer,
  claim: Claim,
  reason: string,
  baseUrl: string,
): Mail {
  const v = { ...values(settings, customer, claim, baseUrl), reason };
  return {
    to: toLine(customer),
    subject: fillTemplate(settings.email_reject_subject, v),
    text: fillTemplate(settings.email_reject_body, v),
  };
}

/**
 * Which email a booking calls for as it stands: the confirmation once it is confirmed, the
 * rejection while it is held after a rejected slip, and none in any other state.
 */
export function noticeKind(claim: Pick<Claim, "status" | "reject_reason">): "confirm" | "reject" | null {
  if (claim.status === "confirmed") return "confirm";
  if (claim.status === "held" && claim.reject_reason.trim()) return "reject";
  return null;
}

export const DRIVE_LINK_PLACEHOLDER = "[GG drive link]";

/** The photo-link email staff review and send after the shoot. */
export function buildPhotoDraft(
  settings: Settings,
  customer: Customer,
  driveLink: string | null,
): { to: string; subject: string; body: string } {
  const v = { name: customer.name };
  const body = fillTemplate(settings.email_photo_body, v);
  return {
    to: toLine(customer),
    subject: fillTemplate(settings.email_photo_subject, v),
    body: driveLink ? body.split(DRIVE_LINK_PLACEHOLDER).join(driveLink) : body,
  };
}

let transporter: nodemailer.Transporter | null = null;

function transport(): nodemailer.Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: requireEnv("GMAIL_USER"), pass: requireEnv("GMAIL_APP_PASSWORD") },
    });
  }
  return transporter;
}

/** Sends one email from the TASA Gmail account. With EMAIL_DRY_RUN=1 it is only logged. */
export async function sendMail(mail: Mail): Promise<{ sent: boolean; dryRun: boolean }> {
  const to = parseRecipients(mail.to);
  if (emailDryRun()) {
    console.log(`[email dry run] to ${to.join(", ")} — ${mail.subject}\n${mail.text}`);
    return { sent: false, dryRun: true };
  }
  await transport().sendMail({
    from: `TASA Snap Studio <${requireEnv("GMAIL_USER")}>`,
    to,
    subject: mail.subject,
    text: mail.text,
  });
  return { sent: true, dryRun: false };
}

/** Checks the Gmail sign-in without sending anything. */
export async function verifyMailer(): Promise<void> {
  await transport().verify();
}
