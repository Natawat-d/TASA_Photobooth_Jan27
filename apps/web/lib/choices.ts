// The props and poses a customer can choose for their shoot. Their pictures are kept in the
// sheet the same way payment slips are: base64 text split across the cells of one row.

import { MAX_CELL_CHARS, parseJpegUpload } from "./slips";
import type { Choice, ChoiceKind, Place } from "./types";

export const CHOICE_KINDS: readonly ChoiceKind[] = ["prop", "pose"];

/** A choice's picture is small: the browser shrinks it to about 480 px before it is sent. */
export const MAX_CHOICE_BYTES = 150_000;
/** Enough cells for the largest picture the server accepts: 150,000 bytes → 200,000 characters. */
export const MAX_CHOICE_CHUNKS = Math.ceil((Math.ceil(MAX_CHOICE_BYTES / 3) * 4) / MAX_CELL_CHARS);

/** The most props and poses the team can keep, hidden ones included. */
export const MAX_CHOICES = 60;
/** The most one customer can pick. */
export const MAX_PICKS = 12;

/** Checks the picture uploaded for a choice and returns its bytes. */
export function parseChoiceImage(input: string): Buffer {
  return parseJpegUpload(input, MAX_CHOICE_BYTES, {
    notJpeg: "The picture must be a JPEG image.",
    unreadable: "The picture could not be read. Please choose it again.",
    tooLarge: "The picture is too large.",
  });
}

/**
 * Where a choice's picture is served, or "" when it has none. The address changes whenever
 * the picture may have changed, so browsers can keep a copy for as long as they like.
 */
export function choiceImageUrl(c: Pick<Choice, "id" | "updated_at" | "bytes">): string {
  if (!c.bytes) return "";
  return `/api/choices/${encodeURIComponent(c.id)}/image?v=${c.updated_at.replace(/\D/g, "") || "0"}`;
}

/**
 * True when staff still have to choose props and a pose for this customer: they are at the
 * props station, nothing is chosen yet, and there is something on show to choose from.
 */
export function stillToChoose(c: { place: Place | null; picked_at: string }, offered: boolean): boolean {
  return offered && c.place?.kind === "choose" && !c.picked_at;
}

/**
 * The line under the heading of the props page. `station` is the name of the props station,
 * null when the team has removed it. An empty list does not take the station away: people
 * are still sent to it, so the line says what to do about that.
 */
export function onShowNote(shown: number, station: string | null): string {
  if (shown > 0) return station ? `${shown} on show.` : `${shown} on show. There is no props station now: customers choose on their own pass.`;
  if (!station) return "Nothing is on show yet.";
  return `Nothing is on show yet, but people are still sent to the "${station}" station. Add a prop or a pose below, or remove that station on the Stations page.`;
}

export const KIND_LABEL: Record<ChoiceKind, { one: string; many: string }> = {
  prop: { one: "Prop", many: "Props" },
  pose: { one: "Pose", many: "Poses" },
};
