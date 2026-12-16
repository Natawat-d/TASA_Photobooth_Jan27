// The two things a customer can book: a session in the studio, or one outdoors. Each has its
// own slots (the `product` column of the Slots tab), its own price and its own deposit.

import { normalizeDate, parseIsoMs } from "./time";
import type { Claim, Customer, Settings } from "./types";

export const PRODUCTS = ["studio", "outdoor"] as const;
export type Product = (typeof PRODUCTS)[number];

/**
 * What a product cell in the sheet means, or null for a word the site does not know.
 * A blank cell is the studio session, so rows written before there were two products stay
 * what they were.
 */
export function readProduct(raw: string | undefined): Product | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "studio";
  return (PRODUCTS as readonly string[]).includes(value) ? (value as Product) : null;
}

/** The same, for a booking: it is never dropped for an unknown word; it counts as studio. */
export function productOf(raw: string | undefined): Product {
  return readProduct(raw) ?? "studio";
}

/**
 * Which session a customer row is: the kind of the slot they booked, else the kind chosen when
 * the session was started, else the studio.
 */
export function sessionProduct(c: { product?: string }, claim: { product: Product } | null | undefined): Product {
  return claim?.product ?? productOf(c.product);
}

export type ProductInfo = {
  id: Product;
  /** "Studio session" */
  name: string;
  /** "Studio": for a tag or a button. */
  short: string;
  description: string;
  price: number;
  deposit: number;
  /** Whether students may book it. Staff can always place someone in any slot. */
  open: boolean;
};

type ProductSettings = Pick<
  Settings,
  "package_price" | "package_description" | "deposit_amount" | "outdoor_open" | "outdoor_price" | "outdoor_deposit" | "outdoor_description"
>;

export const PRODUCT_NAME: Record<Product, string> = { studio: "Studio session", outdoor: "Outdoor session" };
export const PRODUCT_SHORT: Record<Product, string> = { studio: "Studio", outdoor: "Outdoor" };

export function productInfo(settings: ProductSettings, product: Product): ProductInfo {
  const base = { id: product, name: PRODUCT_NAME[product], short: PRODUCT_SHORT[product] };
  if (product === "outdoor") {
    return { ...base, description: settings.outdoor_description, price: settings.outdoor_price, deposit: settings.outdoor_deposit, open: settings.outdoor_open };
  }
  return { ...base, description: settings.package_description, price: settings.package_price, deposit: settings.deposit_amount, open: true };
}

/** The products students can book now, studio first. */
export function productsOnOffer(settings: ProductSettings): ProductInfo[] {
  return PRODUCTS.map((p) => productInfo(settings, p)).filter((p) => p.open);
}

/** Whether booking a slot on this day costs the full price instead of the deposit (the `full_price_days` setting). */
export function isFullPriceDay(settings: Pick<Settings, "full_price_days">, date: string): boolean {
  return (settings.full_price_days ?? "")
    .split(/[,\s]+/)
    .some((d) => d.trim() && normalizeDate(d.trim()) === date);
}

type AmountSettings = ProductSettings & Pick<Settings, "full_price_days" | "price_minimal_frame" | "price_luxury_frame" | "price_extra_print">;

/**
 * What a held slot asks to be paid to book it, now: the deposit, or on a full-price day the
 * whole price, the session and the add-ons asked for (every extra print asked for is charged:
 * the free ones come on top).
 */
export function amountToBook(
  settings: AmountSettings,
  claim: Pick<Claim, "product" | "date">,
  customer: Pick<Customer, "minimal_frames" | "luxury_frames" | "extra_prints"> | null,
): number {
  if (!isFullPriceDay(settings, claim.date)) return productInfo(settings, claim.product).deposit;
  return wholePrice(settings, claim.product, customer);
}

/** The session's price plus the add-ons asked for when registering. */
export function wholePrice(
  settings: AmountSettings,
  product: Product,
  customer: Pick<Customer, "minimal_frames" | "luxury_frames" | "extra_prints"> | null,
): number {
  const asked = customer
    ? customer.minimal_frames * settings.price_minimal_frame + customer.luxury_frames * settings.price_luxury_frame + customer.extra_prints * settings.price_extra_print
    : 0;
  return productInfo(settings, product).price + asked;
}

/** What a booking counts as paid once its deposit is in: the amount kept on it, or the deposit setting for one from before. */
export function paidAmountOf(settings: ProductSettings, claim: Pick<Claim, "product" | "deposit_amount">): number {
  const kept = Number(claim.deposit_amount);
  return Number.isFinite(kept) && kept > 0 ? kept : productInfo(settings, claim.product).deposit;
}

/**
 * The prices a balance is worked out from, for one product: the same extras, with that
 * product's package price, and what the booking paid to book (the product's deposit when no
 * booking is given).
 */
export function pricesFor<S extends ProductSettings>(
  settings: S,
  product: Product,
  claim?: Pick<Claim, "product" | "deposit_amount"> | null,
): S & { package_label: string } {
  const info = productInfo(settings, product);
  const deposit = claim ? paidAmountOf(settings, claim) : info.deposit;
  return { ...settings, package_price: info.price, deposit_amount: deposit, package_label: product === "studio" ? "Package" : `${info.short} package` };
}

/** "150 ฿", or "150 ฿ (studio) or 200 ฿ (outdoor)" when the products ask for different deposits. */
export function depositWords(products: ProductInfo[]): string {
  const say = (n: number) => `${n.toLocaleString("en-US")} ฿`;
  const amounts = new Set(products.map((p) => p.deposit));
  if (amounts.size <= 1) return say(products[0]?.deposit ?? 0);
  return products.map((p) => `${say(p.deposit)} (${p.short.toLowerCase()})`).join(" or ");
}

/** How long one shoot of a product takes, in minutes: what the booth countdown starts from. */
/**
 * About how many minutes are left of a shoot that started at `startedAt`, never more than a
 * whole shoot (a screen's clock can be a few seconds behind). Below 1 once it runs over; null
 * when the start cannot be read.
 */
export function shootMinutesLeft(settings: Pick<Settings, "shoot_minutes" | "outdoor_shoot_minutes">, product: Product, startedAt: string, nowMs: number): number | null {
  const started = parseIsoMs(startedAt);
  if (!Number.isFinite(started)) return null;
  const whole = shootMinutesFor(settings, product);
  return Math.min(whole, Math.ceil((started + whole * 60_000 - nowMs) / 60_000));
}

/**
 * Units of extra time for a shoot that ran from `startedAt` to `endMs`: one for each started
 * block of `extra_time_minutes` past the shoot's length, counted in whole minutes, so the
 * seconds it takes to press Done cost nothing (14 minutes over, in 5-minute blocks: 3).
 */
export function extraTimeUnits(
  settings: Pick<Settings, "shoot_minutes" | "outdoor_shoot_minutes" | "extra_time_minutes">,
  product: Product,
  startedAt: string,
  endMs: number,
): number {
  const started = parseIsoMs(startedAt);
  const block = settings.extra_time_minutes;
  if (!Number.isFinite(started) || !(block > 0)) return 0;
  const over = Math.floor((endMs - started) / 60_000) - shootMinutesFor(settings, product);
  return over > 0 ? Math.ceil(over / block) : 0;
}

export function shootMinutesFor(settings: Pick<Settings, "shoot_minutes" | "outdoor_shoot_minutes">, product: Product): number {
  return product === "outdoor" ? settings.outdoor_shoot_minutes : settings.shoot_minutes;
}

/** How many printed photos a product includes: what an order starts with as free prints. */
export function includedPrintsFor(settings: Pick<Settings, "included_prints" | "outdoor_included_prints">, product: Product): number {
  return product === "outdoor" ? settings.outdoor_included_prints : settings.included_prints;
}

/**
 * The session a staff slot box shows: always the one asked for. A session with no free slot
 * left is still shown, as full, so that staff move someone to the other session only by
 * choosing it, never because the box quietly switched.
 */
export function staffSessionChoice(
  wanted: Product,
  withFreeSlot: readonly Product[],
  /** The session of the booking the customer has now: it stays in the list, so staff can go back to it. */
  current?: Product,
): { product: Product; options: Product[]; full: boolean } {
  return { product: wanted, options: PRODUCTS.filter((p) => p === wanted || p === current || withFreeSlot.includes(p)), full: !withFreeSlot.includes(wanted) };
}

/**
 * The session a student's slot page shows: the one they chose while students can book it,
 * else the first one they can book, with `switched` so the page can say that it changed.
 */
export function studentSessionChoice(wanted: Product, onOffer: readonly Product[]): { product: Product | null; switched: boolean } {
  if (onOffer.includes(wanted)) return { product: wanted, switched: false };
  return { product: onOffer[0] ?? null, switched: onOffer.length > 0 };
}

/** " · outdoor" after a slot time on the staff screens. Nothing for the studio session: it is the usual case. */
export function sessionTag(product: Product | undefined): string {
  return product === "outdoor" ? " · outdoor" : "";
}

/** What staff are told when the slot they are choosing is in another session than the booking's. Empty when it is the same. */
export function sessionChangeNote(settings: ProductSettings, from: Product, to: Product): string {
  if (from === to) return "";
  const say = (p: ProductInfo) => `${p.name.toLowerCase()} (${p.price.toLocaleString("en-US")} ฿)`;
  return `This moves them from the ${say(productInfo(settings, from))} to the ${say(productInfo(settings, to))}. Their price and their pass change with it.`;
}

/**
 * What staff must know before they move a booking whose deposit is paid to the other session:
 * the site keeps no record of the amount on the slip, so after the move it counts the new
 * session's deposit as paid. Empty when nothing changes.
 */
export function sessionMoveNote(settings: ProductSettings, from: Product, to: Product): string {
  const paid = productInfo(settings, from);
  const counted = productInfo(settings, to);
  if (from === to || paid.deposit === counted.deposit) return "";
  const say = (n: number) => `${n.toLocaleString("en-US")} ฿`;
  return (
    `They paid the ${paid.short.toLowerCase()} deposit, ${say(paid.deposit)}. After this move the site counts the ` +
    `${counted.short.toLowerCase()} deposit, ${say(counted.deposit)}, as paid. Settle the ${say(Math.abs(counted.deposit - paid.deposit))} difference with them yourself.`
  );
}
