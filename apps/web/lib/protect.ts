// Warnings in the Google Sheet for the parts a person should not change by hand.
//
// The site finds a record's row by its ID and then writes to that row number. Google Sheets
// cannot "write only if nothing moved", so a sort, or a row inserted or deleted, in the instant
// between the two puts the write on someone else's row. These protections make Sheets ask
// "are you sure?" first. They are warnings only: people can still continue, and the site's own
// writes through the service account are not affected.

import type { TabKey } from "./schema";

/** Every protection the setup script adds starts with this, so it can tell its own from others. */
export const PROTECTION_MARKER = "TASA site:";

/** What people read in the sheet under Data → Protect sheets and ranges. */
export const PROTECTION_NOTES = {
  tab: `${PROTECTION_MARKER} written by the booking site. Do not sort, insert or delete rows here — use a filter view.`,
  header: `${PROTECTION_MARKER} the booking site finds columns by these names. Do not rename or delete them.`,
} as const;

/** "tab": the site writes the whole tab. "header": the team edits the rows, so only row 1 is covered. */
export const PROTECTION_SCOPE: Record<TabKey, keyof typeof PROTECTION_NOTES> = {
  customers: "tab",
  log: "tab",
  sales: "tab",
  stock: "tab",
  bags: "tab",
  bookings: "tab",
  slips: "tab",
  choices: "tab",
  queue: "tab",
  stations: "tab",
  settings: "header",
  slots: "header",
  staff: "header",
};

export type ProtectionRequest = {
  addProtectedRange: {
    protectedRange: {
      /** Without row limits the range is the whole tab. */
      range: { sheetId: number; startRowIndex?: number; endRowIndex?: number };
      description: string;
      warningOnly: true;
    };
  };
};

/**
 * The protections still to add. `protections` are the descriptions of the ones a tab already
 * has: a tab with one of ours is left alone, so running the setup again adds nothing.
 */
export function protectionRequests(tabs: { key: TabKey; sheetId: number; protections: string[] }[]): ProtectionRequest[] {
  return tabs
    .filter((t) => !t.protections.some((d) => d.startsWith(PROTECTION_MARKER)))
    .map((t) => {
      const scope = PROTECTION_SCOPE[t.key];
      return {
        addProtectedRange: {
          protectedRange: {
            range: scope === "header" ? { sheetId: t.sheetId, startRowIndex: 0, endRowIndex: 1 } : { sheetId: t.sheetId },
            description: PROTECTION_NOTES[scope],
            warningOnly: true,
          },
        },
      };
    });
}
