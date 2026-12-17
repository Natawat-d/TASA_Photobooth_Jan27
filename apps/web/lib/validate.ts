import { z } from "zod";
import { MAX_PICKS } from "./choices";
import { isEmail, parseRecipients } from "./email";
import { PRODUCTS } from "./products";
import { MAX_STATION_NAME } from "./stations";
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
  /** Left out by a page from before there were two products: the studio session. */
  product: z.enum(PRODUCTS, { message: "That session does not exist." }).default("studio"),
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
  action: z.enum(["arrive", "start", "done", "no_show", "undo", "reset"]),
});

export const claimDecisionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), reason: text(300).min(1, "Please say why the slip is rejected.") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("notify") }), // send the email about this booking again
]);

/** Staff decide on the customer's slip for the rest of the order. `slip_id` is the slip they looked at. */
export const orderSlipInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), slip_id: z.string().min(1) }),
  z.object({ action: z.literal("reject"), slip_id: z.string().min(1), reason: text(300).min(1, "Please say why the slip is rejected.") }),
]);

export const slotOpenInput = slotInput.and(z.object({ open: z.boolean() }));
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

/** The props and poses chosen for one customer: the ids of the choices. An empty list means none. */
export const picksInput = z.object({
  picks: z.array(z.string().trim().min(1).max(40)).max(MAX_PICKS, `Please choose at most ${MAX_PICKS}.`),
  /** Staff at the props station: also send the customer on to the next station. */
  advance: z.boolean().optional(),
});

/** Sending a customer on to the next station, or back one. */
/** `from` is the station the button was on, so a press on a screen that is out of date is refused. */
export const moveInput = z.object({ to: z.enum(["next", "back"]), from: z.string().trim().min(1).max(80) });

const stationName = z
  .string()
  .trim()
  .min(1, "Please give the station a name.")
  .max(MAX_STATION_NAME, `Please keep the name to ${MAX_STATION_NAME} letters.`);

/** A new station: its name, and the station it comes after (left out: at the end). */
export const stationCreateInput = z.object({ name: stationName, after: z.string().trim().min(1).max(40).optional(), outdoor_camera: z.boolean().optional() });

/** One change to a station: a new name, one place up or down, or removed (false) / brought back (true). */
export const stationPatchInput = z
  .object({ name: stationName.optional(), active: z.boolean().optional(), move: z.enum(["up", "down"]).optional(), product: z.enum(["", "studio", "outdoor"]).optional() })
  .refine((v) => [v.name, v.active, v.move, v.product].filter((x) => x !== undefined).length === 1, "Please change one thing at a time.");

const choiceName = text(60).min(1, "Please give it a name.");

/** A new prop or pose. `image` is a JPEG data URL, or left out for a choice without a picture. */
export const choiceCreateInput = z.object({
  kind: z.enum(["prop", "pose"], { message: "Please say whether it is a prop or a pose." }),
  name: choiceName,
  image: z.string().optional(),
});

/** A change to a prop or pose: a new name, a new picture, or hidden / shown. */
export const choicePatchInput = z
  .object({ name: choiceName.optional(), active: z.boolean().optional(), image: z.string().min(1).optional() })
  .refine((v) => v.name !== undefined || v.active !== undefined || v.image !== undefined, "Nothing to change.");

/** A quick sale at the booth. */
export const saleInput = z.object({
  minimal_frames: count(50),
  luxury_frames: count(50),
  extra_prints: count(50),
  external_prints: count(50),
  method: z.enum(["cash", "promptpay"]),
  note: text(300),
});

/** A quick sale put on a checked-in customer's bill instead of paid at once. */
export const billInput = saleInput.omit({ method: true }).extend({
  customer_id: z.string().trim().min(1, "Choose the customer.").max(64),
});

/** Stock received (positive) or a correction (either way). */
export const stockInput = z.object({
  item: z.enum(["minimal_frame", "luxury_frame", "paper"]),
  qty: z
    .number()
    .int("Type a whole number.")
    .refine((n) => n !== 0 && Math.abs(n) <= 10_000, "Type how many, for example 20 (or -2 to take some off)."),
  note: text(300),
});

/** The kind of a new session: the studio (indoor) or the outdoor one. Left out by an older page: the studio. */
export const sessionInput = z.object({ product: z.enum(PRODUCTS, { message: "Please choose the studio or the outdoor session." }).default("studio") });

/** A customer asks to leave bags: how many, a phone number, and the tick that they agree to the note. */
export const bagInput = z.object({
  bags: count(10),
  phone: text(40).min(1, "Please enter a phone number staff can call."),
  agree: z.literal(true, { message: "Please tick the box to agree before leaving bags." }),
});

/** What staff do with a bag drop-off. `slip_id` is the slip they looked at; `photo` is a JPEG of the bags. */
export const bagActionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), slip_id: z.string().min(1) }),
  z.object({ action: z.literal("reject"), slip_id: z.string().min(1), reason: text(300).min(1, "Please say why the slip is rejected.") }),
  z.object({ action: z.literal("cash") }),
  z.object({ action: z.literal("received"), photo: z.string().min(1).optional() }),
  z.object({ action: z.literal("photo"), photo: z.string().min(1, "Take a picture of the bags first.") }),
  z.object({ action: z.literal("returned") }),
  z.object({ action: z.literal("cancel") }),
]);
