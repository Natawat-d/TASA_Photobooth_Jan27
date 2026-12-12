// Deletes the rehearsal tabs (the ones named with SHEETS_TAB_PREFIX, e.g. test_Customers).
// It refuses to run without a prefix, and it only ever deletes this app's own six tabs.
//
//   npm run drop-test-tabs            → shows what would be deleted
//   npm run drop-test-tabs -- --yes   → deletes them

import { requireEnv, tabPrefix } from "@/lib/env";
import { googleFetch } from "@/lib/google";
import { testTabsToDrop } from "@/lib/schema";
import { createRestSheets, tabRange } from "@/lib/sheets";

async function main() {
  const api = createRestSheets(googleFetch, requireEnv("SPREADSHEET_ID"));
  const meta = await api.meta();
  const titles = testTabsToDrop(meta.map((m) => m.title), tabPrefix());
  if (titles.length === 0) {
    console.log(`No tabs with the prefix "${tabPrefix()}" were found. Nothing to delete.`);
    return;
  }

  const rows = await api.batchGet(titles.map((t) => tabRange(t, "A:A")));
  for (const [i, title] of titles.entries()) console.log(`  ${title}: ${Math.max(0, rows[i].length - 1)} rows`);

  if (!process.argv.includes("--yes")) {
    console.log("\nNothing was deleted. Run again with  -- --yes  to delete these tabs for good.");
    return;
  }
  await api.batchUpdate(
    titles.map((title) => ({ deleteSheet: { sheetId: meta.find((m) => m.title === title)!.sheetId } })),
  );
  console.log(`\nDeleted ${titles.length} tab${titles.length > 1 ? "s" : ""}.`);
}

main().catch((err) => {
  console.error("Not done:", err instanceof Error ? err.message : err);
  process.exit(1);
});
