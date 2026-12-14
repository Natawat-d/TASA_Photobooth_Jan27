// Creates and seeds the tabs the app needs, and makes the sheet warn before a person edits
// the parts the site depends on. Safe to run again: it adds what is missing and never
// overwrites a value someone has changed.
//
//   npm run setup-sheet                      → the tabs named with SHEETS_TAB_PREFIX from .env.local
//   SHEETS_TAB_PREFIX= npm run setup-sheet   → the real tabs

import { requireEnv, tabPrefix } from "@/lib/env";
import { googleFetch } from "@/lib/google";
import { protectionRequests } from "@/lib/protect";
import { TABS, TAB_COLS, tabTitle, type TabKey } from "@/lib/schema";
import { PRODUCTS } from "@/lib/products";
import { SETTING_DEFS, upgradedDefault } from "@/lib/settings";
import { columnsShort, createRestSheets, tabRange } from "@/lib/sheets";
import { SEED_BLOCKS, SLOT_MINUTES, seedTimes } from "@/lib/slotGrid";
import { DEFAULT_STATIONS } from "@/lib/stations";
import { nowIso } from "@/lib/time";

// The slot times an empty Slots tab is filled with: every 20 minutes, with a lunch break, once
// for the studio session and once for the outdoor session. See lib/slotGrid.ts.
const SEED_TIMES = seedTimes(SEED_BLOCKS, SLOT_MINUTES);

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

async function main() {
  const api = createRestSheets(googleFetch, requireEnv("SPREADSHEET_ID"));
  const keys = Object.keys(TABS) as TabKey[];
  console.log(`Setting up tabs with prefix "${tabPrefix()}"`);

  // 1. Create missing tabs.
  let meta = await api.meta();
  const missing = keys.filter((k) => !meta.some((m) => m.title === tabTitle(k)));
  await api.batchUpdate(
    missing.map((k) => ({
      addSheet: {
        properties: {
          title: tabTitle(k),
          gridProperties: { rowCount: 1000, columnCount: Math.max(26, TAB_COLS[k].length + 4) },
        },
      },
    })),
  );
  if (missing.length) console.log(`  created: ${missing.map(tabTitle).join(", ")}`);
  meta = await api.meta();
  const tab = (k: TabKey) => meta.find((m) => m.title === tabTitle(k))!;
  const sheetId = (k: TabKey) => tab(k).sheetId;

  // 2. Headers: write them on an empty tab, add any column a later version needs.
  const headers = await api.batchGet(keys.map((k) => tabRange(tabTitle(k), "1:1")));
  for (const [i, k] of keys.entries()) {
    const existing = (headers[i][0] ?? []).map((h) => h.trim());
    const toAdd = TAB_COLS[k].filter((c) => !existing.includes(c));
    if (toAdd.length === 0) continue;
    const start = existing.length;
    const short = columnsShort(tab(k).columnCount, start + toAdd.length);
    if (short > 0) {
      await api.batchUpdate([{ appendDimension: { sheetId: sheetId(k), dimension: "COLUMNS", length: short } }]);
      console.log(`  ${tabTitle(k)}: widened by ${short} column${short > 1 ? "s" : ""}`);
    }
    await api.updateCells(
      tabTitle(k),
      1,
      toAdd.map((c, j) => ({ col: start + j, value: c })),
    );
    console.log(`  ${tabTitle(k)}: added ${toAdd.length} header${toAdd.length > 1 ? "s" : ""}`);
  }

  // 3. Plain-text cells everywhere, so the sheet never turns 0812345678 into a number or a
  //    typed date into another format. Bold, frozen header. The text of a picture (slips, and
  //    the props and poses) is clipped, not wrapped.
  await api.batchUpdate(
    keys.flatMap((k) => [
      {
        repeatCell: {
          range: { sheetId: sheetId(k) },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: "TEXT" },
              wrapStrategy: k === "slips" || k === "choices" ? "CLIP" : "OVERFLOW_CELL",
              verticalAlignment: "TOP",
            },
          },
          fields: "userEnteredFormat(numberFormat,wrapStrategy,verticalAlignment)",
        },
      },
      {
        repeatCell: {
          range: { sheetId: sheetId(k), startRowIndex: 0, endRowIndex: 1 },
          cell: { userEnteredFormat: { textFormat: { bold: true } } },
          fields: "userEnteredFormat.textFormat.bold",
        },
      },
      {
        updateSheetProperties: {
          properties: { sheetId: sheetId(k), gridProperties: { frozenRowCount: 1 } },
          fields: "gridProperties.frozenRowCount",
        },
      },
    ]),
  );

  // 4. A warning before anyone edits what the site depends on: the whole of the tabs the site
  //    writes, and the header row of the tabs the team edits. People can still continue, and
  //    the site's own writes are not affected. A tab that already has our protection is skipped.
  const protect = protectionRequests(keys.map((k) => ({ key: k, sheetId: sheetId(k), protections: tab(k).protections })));
  await api.batchUpdate(protect);
  if (protect.length) {
    const names = protect.map(({ addProtectedRange: { protectedRange: p } }) => {
      const key = keys.find((k) => sheetId(k) === p.range.sheetId)!;
      return p.range.endRowIndex === 1 ? `${tabTitle(key)} (row 1)` : tabTitle(key);
    });
    console.log(`  warning before editing added to: ${names.join(", ")}`);
  }

  // 5. Seed rows.
  const [settings, slots, staff, stations] = await api.batchGet([
    tabRange(tabTitle("settings")),
    tabRange(tabTitle("slots")),
    tabRange(tabTitle("staff")),
    tabRange(tabTitle("stations")),
  ]);

  const haveKeys = new Set(settings.slice(1).map((r) => (r[0] ?? "").trim()));
  const newSettings = SETTING_DEFS.filter((d) => !haveKeys.has(d.key)).map((d) => [d.key, d.value, d.description]);
  if (newSettings.length) {
    await api.append(tabTitle("settings"), newSettings);
    console.log(`  Settings: added ${newSettings.length} row${newSettings.length > 1 ? "s" : ""}`);
  }
  // A text that is still, to the letter, a default of an earlier version has never been
  // edited: it moves on to the current default. Anything the team has changed stays.
  for (const [i, r] of settings.entries()) {
    const key = (r[0] ?? "").trim();
    const next = i > 0 ? upgradedDefault(key, r[1] ?? "") : null;
    if (next === null) continue;
    await api.updateCells(tabTitle("settings"), i + 1, [{ col: 1, value: next }]);
    console.log(`  Settings: ${key} was still the earlier default text, now the current one`);
  }

  if (slots.length <= 1) {
    const dates = list(process.env.SEED_SLOT_DATES);
    const rows = dates.flatMap((d) => PRODUCTS.flatMap((p) => SEED_TIMES.map((t) => [d, t, "yes", p])));
    if (rows.length) {
      await api.append(tabTitle("slots"), rows);
      console.log(`  Slots: added ${rows.length} slots on ${dates.join(", ")} (${SEED_TIMES.length} a day for each of ${PRODUCTS.join(" and ")}, ${SLOT_MINUTES} minutes apart)`);
    } else {
      console.log("  Slots: left empty (set SEED_SLOT_DATES, or add rows by hand)");
    }
  }

  if (staff.length <= 1) {
    const emails = list(process.env.SEED_STAFF_EMAILS);
    if (emails.length) {
      await api.append(tabTitle("staff"), emails.map((e) => [e.toLowerCase(), ""]));
      console.log(`  Staff: added ${emails.length} account${emails.length > 1 ? "s" : ""}`);
    } else {
      console.log("  Staff: left empty (set SEED_STAFF_EMAILS, or add rows by hand)");
    }
  }

  // The stations of the booth day. The site runs on these four even with the tab empty; having
  // them in the sheet shows the team what there is to edit on the Stations page.
  if (stations.length <= 1) {
    const now = nowIso();
    await api.append(
      tabTitle("stations"),
      DEFAULT_STATIONS.map((s) => [s.id, s.name, s.kind, String(s.sort), "yes", now, now]),
    );
    console.log(`  Stations: added the ${DEFAULT_STATIONS.length} built-in stations (${DEFAULT_STATIONS.map((s) => s.name).join(", ")})`);
  }

  console.log("Done.");
}

main().catch((err) => {
  console.error("Setup failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
