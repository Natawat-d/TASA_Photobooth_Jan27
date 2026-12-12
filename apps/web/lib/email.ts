import nodemailer from "nodemailer";
import { emailDryRun, requireEnv } from "./env";
import { fillTemplate } from "./settings";
import { formatDay, formatTime } from "./time";
import type { Claim, Customer, Settings } from "./types";

export type Mail = { to: string; subject: string; text: string };

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
export const isEmail = (value: string): boolean => EMAIL_RE.test(value.trim());

/** Where a customer's emails go: the address they asked for, else the one they sign in with. */
export function recipientOf(customer: Pick<Customer, "photo_email" | "email">): string {
  return (customer.photo_email || customer.email).trim();
}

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
    to: recipientOf(customer),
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
    to: recipientOf(customer),
    subject: fillTemplate(settings.email_reject_subject, v),
    text: fillTemplate(settings.email_reject_body, v),
  };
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
    to: recipientOf(customer),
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
  const to = mail.to.trim();
  if (!isEmail(to)) throw new Error(`"${to}" is not an email address.`);
  if (emailDryRun()) {
    console.log(`[email dry run] to ${to} — ${mail.subject}\n${mail.text}`);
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
