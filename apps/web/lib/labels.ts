import type { Status } from "./types";

export type Tone = "muted" | "gold" | "navy" | "red" | "green";

/** How each step of the journey is named on screen. */
export const STATUS_LABEL: Record<Status, { label: string; tone: Tone }> = {
  registered: { label: "No slot yet", tone: "muted" },
  slot_held: { label: "Waiting for deposit", tone: "gold" },
  slip_submitted: { label: "Slip to check", tone: "red" },
  slip_rejected: { label: "Slip rejected", tone: "red" },
  confirmed: { label: "Confirmed", tone: "green" },
  arrived: { label: "Arrived", tone: "navy" },
  shooting: { label: "Shooting", tone: "navy" },
  done: { label: "Done", tone: "green" },
  no_show: { label: "No-show", tone: "muted" },
  cancelled: { label: "Cancelled", tone: "muted" },
};

export const baht = (amount: number): string => `${amount.toLocaleString("en-US")} ฿`;
