// A person can come more than once. Each visit is a round: a row of its own in Customers, with
// its own queue number, order and payment. The first round is the row they registered with;
// each later one points back to it with `round_of`. Pure.

import type { Customer } from "./types";

type RoundRow = Pick<Customer, "id" | "email" | "round" | "round_of" | "row">;

/** The id of the person's first round: the same for all their rounds. */
export const firstRoundId = (c: Pick<Customer, "id" | "round_of">): string => c.round_of || c.id;

/** The latest round of a sign-in email: the one their page and their changes go to. */
export function latestByEmail<T extends RoundRow>(customers: T[], email: string): T | null {
  const wanted = email.trim().toLowerCase();
  if (!wanted) return null;
  let best: T | null = null;
  for (const c of customers) {
    if (c.email !== wanted) continue;
    if (!best || c.round > best.round || (c.round === best.round && c.row < best.row)) best = c;
  }
  return best;
}

/** Whether a later round of the same person exists, so this one can no longer start another. */
export function hasLaterRound(customers: RoundRow[], c: RoundRow): boolean {
  const first = firstRoundId(c);
  return customers.some((x) => firstRoundId(x) === first && x.round > c.round);
}
