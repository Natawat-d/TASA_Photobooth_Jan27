import nodemailer from "nodemailer";
import { emailDryRun, requireEnv } from "./env";
import { PRODUCT_NAME } from "./products";
import { fillTemplate } from "./settings";
import { formatDay, formatTime } from "./time";
import type { Claim, Customer, Settings } from "./types";

/** `to` is one address, or several separated by commas. */
export type Mail = { to: string; subject: string; text: string };

// A plain address only. Quotes, brackets, colons and backslashes are refused: they are legal
// in rare addresses but they also carry special meaning (comments, groups, routes) to mail
// software, and nobody's real address here needs them.
const EMAIL_RE = /^[^\s@,;<>()[\]:\\"]+@[^\s@,;<>()[\]:\\"]+\.[^\s@,;<>()[\]:\\"]+$/;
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
    product: PRODUCT_NAME[claim.product],
    ref: claim.ref_no,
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

/** Sent shortly before a confirmed slot. `minutesLeft` is rounded to the nearest five for the wording. */
export function buildReminderEmail(settings: Settings, customer: Customer, claim: Claim, baseUrl: string, minutesLeft: number): Mail {
  const v = { ...values(settings, customer, claim, baseUrl), minutes: Math.max(5, Math.round(minutesLeft / 5) * 5) };
  return {
    to: toLine(customer),
    subject: fillTemplate(settings.email_reminder_subject, v),
    text: fillTemplate(settings.email_reminder_body, v),
  };
}

export { noticeKind } from "./booking";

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

type Transporter = ReturnType<typeof nodemailer.createTransport>;

let transporter: Transporter | null = null;

function transport(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: requireEnv("GMAIL_USER"), pass: requireEnv("GMAIL_APP_PASSWORD") },
      // A mail server that stops answering must fail soon, not hold a request for minutes.
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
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
