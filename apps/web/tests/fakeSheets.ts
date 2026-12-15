import type { SheetsApi } from "@/lib/sheets";
import { CHOICE_COLS, CLAIM_COLS, CUSTOMER_COLS, QUEUE_COLS, SLIP_COLS, SLOT_COLS, STATION_COLS, TABS, LOG_COLS, SALE_COLS, STOCK_COLS, BAG_COLS } from "@/lib/schema";

function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** What the `after` hook is told about the call it runs inside. */
export type SheetCall =
  | { op: "read"; ranges: string[]; nth: number }
  | { op: "append"; tab: string; row: number }
  | { op: "update"; tab: string; row: number };

/**
 * An in-memory spreadsheet that behaves like the Sheets API calls the app makes:
 * values are kept exactly as sent, reads drop trailing empty cells and rows, appends
 * land after the last row with data, and every call yields so calls can interleave.
 */
export class FakeSheets implements SheetsApi {
  tabs = new Map<string, string[][]>();
  reads = 0;
  writes = 0;

  /**
   * For tests where two things must overlap. Runs when a call has done its work and before
   * it answers the app: a read has already collected its data, a write is already in the tab.
   * Awaiting here holds the answer back (so something else can happen meanwhile); throwing
   * here is a reply that never arrived.
   */
  after: ((call: SheetCall) => void | Promise<void>) | null = null;

  constructor(prefix = "") {
    this.tabs.set(prefix + TABS.settings, [["key", "value", "description"]]);
    this.tabs.set(prefix + TABS.slots, [[...SLOT_COLS]]);
    this.tabs.set(prefix + TABS.staff, [["email", "name"]]);
    this.tabs.set(prefix + TABS.customers, [[...CUSTOMER_COLS]]);
    this.tabs.set(prefix + TABS.bookings, [[...CLAIM_COLS]]);
    this.tabs.set(prefix + TABS.slips, [[...SLIP_COLS]]);
    this.tabs.set(prefix + TABS.choices, [[...CHOICE_COLS]]);
    this.tabs.set(prefix + TABS.queue, [[...QUEUE_COLS]]);
    this.tabs.set(prefix + TABS.stations, [[...STATION_COLS]]);
    this.tabs.set(prefix + TABS.log, [[...LOG_COLS]]);
    this.tabs.set(prefix + TABS.sales, [[...SALE_COLS]]);
    this.tabs.set(prefix + TABS.stock, [[...STOCK_COLS]]);
    this.tabs.set(prefix + TABS.bags, [[...BAG_COLS]]);
  }

  /** A copy of a tab's rows, header included, for tests that look at what was written. */
  tabRows(tab: string): string[][] {
    return this.rows(tab).map((r) => [...r]);
  }

  private rows(tab: string): string[][] {
    const rows = this.tabs.get(tab);
    if (!rows) throw new Error(`Unable to parse range: ${tab}`);
    return rows;
  }

  private static trimmed(rows: string[][]): string[][] {
    const out = rows.map((r) => {
      const copy = [...r];
      while (copy.length && (copy[copy.length - 1] ?? "") === "") copy.pop();
      return copy.map((v) => v ?? "");
    });
    while (out.length && out[out.length - 1].length === 0) out.pop();
    return out;
  }

  async batchGet(ranges: string[]): Promise<string[][][]> {
    await Promise.resolve();
    const nth = ++this.reads;
    const result = ranges.map((range) => {
      const m = range.match(/^'(.+)'(?:!([A-Z]+)(\d*):([A-Z]+)(\d*))?$/);
      if (!m) throw new Error(`Unable to parse range: ${range}`);
      const all = this.rows(m[1]);
      if (!m[2]) return FakeSheets.trimmed(all);
      const c1 = colIndex(m[2]);
      const c2 = colIndex(m[4]);
      const r1 = m[3] ? Number(m[3]) - 1 : 0;
      const r2 = m[5] ? Number(m[5]) - 1 : all.length - 1;
      const slice = all.slice(r1, r2 + 1).map((r) => {
        const cells: string[] = [];
        for (let c = c1; c <= c2; c++) cells.push(r[c] ?? "");
        return cells;
      });
      return FakeSheets.trimmed(slice);
    });
    await this.after?.({ op: "read", ranges, nth });
    return result;
  }

  async append(tab: string, rows: string[][]): Promise<number> {
    await Promise.resolve();
    this.writes++;
    const all = this.rows(tab);
    while (all.length && all[all.length - 1].every((v) => (v ?? "") === "")) all.pop();
    const first = all.length + 1;
    for (const r of rows) all.push([...r]);
    await this.after?.({ op: "append", tab, row: first });
    return first;
  }

  async updateCells(tab: string, row: number, cells: { col: number; value: string }[]): Promise<void> {
    await Promise.resolve();
    this.writes++;
    const all = this.rows(tab);
    while (all.length < row) all.push([]);
    for (const { col, value } of cells) {
      const r = all[row - 1];
      while (r.length <= col) r.push("");
      r[col] = value;
    }
    await this.after?.({ op: "update", tab, row });
  }

  // ── helpers for tests: things a person might do to the sheet ──

  /** Adds a row the way a person typing into the sheet would. */
  addRow(tab: string, cells: string[]): void {
    this.rows(tab).push(cells);
  }

  /** Inserts a column at a position in every row, as a person adding their own notes column would. */
  insertColumn(tab: string, at: number, header: string, fill = ""): void {
    this.rows(tab).forEach((r, i) => {
      while (r.length < at) r.push("");
      r.splice(at, 0, i === 0 ? header : fill);
    });
  }

  /** Reverses the data rows, as sorting the sheet would. */
  reverseRows(tab: string): void {
    const all = this.rows(tab);
    const [header, ...data] = all;
    this.tabs.set(tab, [header, ...data.reverse()]);
  }

  cell(tab: string, row: number, header: string): string {
    const all = this.rows(tab);
    const col = all[0].indexOf(header);
    return all[row - 1]?.[col] ?? "";
  }

  findRow(tab: string, header: string, value: string): number {
    const all = this.rows(tab);
    const col = all[0].indexOf(header);
    return all.findIndex((r, i) => i > 0 && r[col] === value) + 1;
  }
}
