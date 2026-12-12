import { z } from "zod";
import { isEmail, parseRecipients } from "./email";
import { normalizeDate, normalizeTime } from "./time";

const text = (max: number) => z.string().trim().max(max, `Please keep this under ${max} characters.`);
const count = (max: number) =>
  z
    .number({ message: "Please enter a whole number." })
    .int("Please enter a whole number.")
    .min(0, "A quantity cannot be negative.")
    .max(max, `That is more than ${max}. Please check the number.`);

const email = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isEmail, "Please enter a valid email address.");

const detailFields = {
  name: text(120).min(1, "Please enter your name."),
  student_id: text(40),
  program: text(80),
  photo_email: email,
  whatsapp: text(40),
  minimal_frames: count(20),
  luxury_frames: count(20),
  extra_prints: count(20),
  notes: text(1000),
};

/** What a student fills in. The consent tick is required and then dropped. */
export const detailsInput = z
  .object({
    ...detailFields,
    consent: z.literal(true, { message: "Please tick the box to agree before registering." }),
  })
  .transform(({ consent: _consent, ...details }) => details);

/** What staff fill in for a walk-in: the email may be left out. */
export const walkInInput = z.object({
  ...detailFields,
  photo_email: z.union([z.literal(""), email]),
  email: z.union([z.literal(""), email]),
});

/** A staff edit of a customer's details: any subset of the fields. */
export const detailsPatchInput = z.object(detailFields).partial();

export const slotInput = z.object({
  date: z.string().transform((v, ctx) => {
    const d = normalizeDate(v);
    if (!d) ctx.addIssue({ code: "custom", message: "That date is not valid." });
    return d ?? "";
  }),
  time: z.string().transform((v, ctx) => {
    const t = normalizeTime(v);
    if (!t) ctx.addIssue({ code: "custom", message: "That time is not valid." });
    return t ?? "";
  }),
});

export const orderInput = z.object({
  all_prints: count(99),
  free_prints: count(99),
  luxury_frames: count(99),
  minimal_frames: count(99),
  extra_time: count(99),
  external_print: count(99),
  note: text(1000),
  balance_paid: count(100_000),
});

export const progressInput = z.object({
  action: z.enum(["arrive", "start", "done", "no_show", "undo"]),
});

export const claimDecisionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), reason: text(300).min(1, "Please say why the slip is rejected.") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("notify") }), // send the email about this booking again
]);

export const reserveInput = slotInput.and(z.object({ customer_id: z.string().min(1), confirm: z.boolean() }));

/** One address or several, returned as a tidy comma-separated list. */
const recipients = z.string().transform((value, ctx) => {
  try {
    return parseRecipients(value).join(", ");
  } catch (error) {
    ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : "Please enter an email address." });
    return z.NEVER;
  }
});

export const emailInput = z.object({
  customer_id: z.string().min(1),
  to: recipients,
  subject: text(200).min(1, "Please enter a subject."),
  body: z.string().min(1, "The email is empty.").max(10_000),
});
