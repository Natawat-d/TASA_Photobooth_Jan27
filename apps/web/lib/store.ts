import { requireEnv } from "./env";
import { googleFetch } from "./google";
import {
  CLAIM_COLS,
  CLAIM_STATUSES,
  CUSTOMER_COLS,
  CUSTOMER_NUMBER_COLS,
  SLIP_META_COLS,
  headerIndex,
  tabTitle,
} from "./schema";
import { parseBool, parseCount, parseSettings } from "./settings";
import { createRestSheets, colLetter, tabRange, type SheetsApi } from "./sheets";
import { chunkBase64, joinChunks } from "./slips";
import { normalizeDate, normalizeTime, nowIso } from "./time";
import type { Claim, ClaimStatus, Customer, Settings, Slot } from "./types";

type Cols = Map<string, number>;

/** Everything the app knows, read from the sheet in one request. */
export type Snapshot = {
  fetchedAt: number;
  settings: Settings;
  slots: Slot[];
  staff: Set<string>;
  customers: Customer[];
  claims: Claim[];
  customerCols: Cols;
  claimCols: Cols;
};

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

const CACHE_MS = 5_000;
/** A snapshot this recent may be used to find the row for a write. */
const WRITE_FRESH_MS = 4_000;

let api: SheetsApi | null = null;
let cache: Snapshot | null = null;
let inflight: Promise<Snapshot> | null = null;
let generation = 0;

/** Replaces the spreadsheet connection. Used by tests. */
export function setSheetsApi(next: SheetsApi): void {
  api = next;
  invalidate();
}

function sheets(): SheetsApi {
  if (!api) api = createRestSheets(googleFetch, requireEnv("SPREADSHEET_ID"));
  return api;
}

export function invalidate(): void {
  generation++;
  cache = null;
  inflight = null;
}

/**
 * Reads the sheet. Without `fresh`, a copy up to 5 seconds old is reused, which keeps
 * page views and status polling inside Google's read quota. Anything that decides who
 * holds a slot, or finds a row to write to, must pass `fresh: true`.
 */
export async function loadSnapshot(opts: { fresh?: boolean } = {}): Promise<Snapshot> {
  if (!opts.fresh) {
    if (cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache;
    if (inflight) return inflight;
  }
  const startedIn = generation;
  const reading = readAll().then((snap) => {
    if (generation === startedIn) cache = snap;
    return snap;
  });
  if (!opts.fresh) {
    inflight = reading;
    const clear = () => {
      if (inflight === reading) inflight = null;
    };
    reading.then(clear, clear);
  }
  return reading;
}

async function readAll(): Promise<Snapshot> {
  const [settingsRows, slotRows, staffRows, customerRows, claimRows] = await sheets().batchGet([
    tabRange(tabTitle("settings")),
    tabRange(tabTitle("slots")),
    tabRange(tabTitle("staff")),
    tabRange(tabTitle("customers")),
    tabRange(tabTitle("bookings")),
  ]);

  const settingCols = headerIndex("settings", settingsRows[0]);
  const settings = parseSettings(
    settingsRows.slice(1).map((r) => ({
      key: (r[settingCols.get("key")!] ?? "").trim(),
      value: r[settingCols.get("value")!] ?? "",
    })),
  );

  const slotCols = headerIndex("slots", slotRows[0]);
  const seen = new Set<string>();
  const slots: Slot[] = [];
  for (const r of slotRows.slice(1)) {
    const date = normalizeDate(r[slotCols.get("date")!] ?? "");
    const time = normalizeTime(r[slotCols.get("time")!] ?? "");
    if (!date || !time || seen.has(`${date} ${time}`)) continue;
    seen.add(`${date} ${time}`);
    slots.push({ date, time, open: parseBool(r[slotCols.get("open")!] ?? "") });
  }
  slots.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  const staffCols = headerIndex("staff", staffRows[0]);
  const staff = new Set(
    staffRows
      .slice(1)
      .map((r) => (r[staffCols.get("email")!] ?? "").trim().toLowerCase())
      .filter(Boolean),
  );

  const customerCols = headerIndex("customers", customerRows[0]);
  const customers: Customer[] = [];
  const emails = new Set<string>();
  customerRows.slice(1).forEach((r, i) => {
    const c = rowToCustomer(r, customerCols, i + 2);
    if (!c) return;
    if (c.email) {
      if (emails.has(c.email)) return; // a second registration for the same account is ignored
      emails.add(c.email);
    }
    customers.push(c);
  });

  const claimCols = headerIndex("bookings", claimRows[0]);
  const claims: Claim[] = [];
  claimRows.slice(1).forEach((r, i) => {
    const c = rowToClaim(r, claimCols, i + 2);
    if (c) claims.push(c);
  });

  return { fetchedAt: Date.now(), settings, slots, staff, customers, claims, customerCols, claimCols };
}

function rowToCustomer(cells: string[], cols: Cols, row: number): Customer | null {
  const get = (name: string) => cells[cols.get(name)!] ?? "";
  const id = get("id").trim();
  if (!id) return null;
  const out: Record<string, string | number> = { row };
  for (const col of CUSTOMER_COLS) {
    out[col] = CUSTOMER_NUMBER_COLS.has(col) ? (parseCount(get(col)) ?? 0) : get(col);
  }
  out.id = id;
  out.email = get("email").trim().toLowerCase();
  return out as unknown as Customer;
}

function rowToClaim(cells: string[], cols: Cols, row: number): Claim | null {
  const get = (name: string) => cells[cols.get(name)!] ?? "";
  const claim_id = get("claim_id").trim();
  const date = normalizeDate(get("date"));
  const time = normalizeTime(get("time"));
  if (!claim_id || !date || !time) return null;
  const rawStatus = get("status").trim().toLowerCase();
  const status = (CLAIM_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as ClaimStatus) : "cancelled";
  const out: Record<string, string | number> = { row };
  for (const col of CLAIM_COLS) out[col] = get(col);
  return { ...(out as unknown as Claim), claim_id, date, time, status, customer_id: get("customer_id").trim() };
}

const toCell = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

/** Lays a record out under the sheet's current headers, wherever a person may have moved them. */
function toRow(record: Record<string, unknown>, order: readonly string[], cols: Cols): string[] {
  const width = Math.max(...order.map((c) => cols.get(c)!)) + 1;
  const row = new Array<string>(width).fill("");
  for (const col of order) row[cols.get(col)!] = toCell(record[col]);
  return row;
}

async function forWrite(snap?: Snapshot): Promise<Snapshot> {
  if (snap && Date.now() - snap.fetchedAt < WRITE_FRESH_MS) return snap;
  return loadSnapshot({ fresh: true });
}

export async function insertCustomer(fields: Omit<Customer, "row">, snap?: Snapshot): Promise<void> {
  const s = await forWrite(snap);
  await sheets().append(tabTitle("customers"), [toRow(fields, CUSTOMER_COLS, s.customerCols)]);
  invalidate();
}

export async function patchCustomer(
  id: string,
  patch: Partial<Omit<Customer, "row" | "id">>,
  snap?: Snapshot,
): Promise<Customer> {
  const s = await forWrite(snap);
  const current = s.customers.find((c) => c.id === id);
  if (!current) throw new NotFoundError(`Customer ${id} not found`);
  const changes = { ...patch, updated_at: nowIso() };
  const cells = Object.entries(changes).map(([key, value]) => ({ col: s.customerCols.get(key)!, value: toCell(value) }));
  await sheets().updateCells(tabTitle("customers"), current.row, cells);
  invalidate();
  return { ...current, ...changes };
}

export async function insertClaim(fields: Omit<Claim, "row">, snap?: Snapshot): Promise<void> {
  const s = await forWrite(snap);
  await sheets().append(tabTitle("bookings"), [toRow(fields, CLAIM_COLS, s.claimCols)]);
  invalidate();
}

export async function patchClaim(
  claimId: string,
  patch: Partial<Omit<Claim, "row" | "claim_id">>,
  snap?: Snapshot,
): Promise<Claim> {
  const s = await forWrite(snap);
  const current = s.claims.find((c) => c.claim_id === claimId);
  if (!current) throw new NotFoundError(`Booking ${claimId} not found`);
  const changes = { ...patch, updated_at: nowIso() };
  const cells = Object.entries(changes).map(([key, value]) => ({ col: s.claimCols.get(key)!, value: toCell(value) }));
  await sheets().updateCells(tabTitle("bookings"), current.row, cells);
  invalidate();
  return { ...current, ...changes };
}

export async function insertSlip(slip: {
  slip_id: string;
  customer_id: string;
  claim_id: string;
  created_at: string;
  bytes: Buffer;
}): Promise<void> {
  const chunks = chunkBase64(slip.bytes.toString("base64"));
  const row = [
    slip.slip_id,
    slip.customer_id,
    slip.claim_id,
    slip.created_at,
    String(slip.bytes.length),
    String(chunks.length),
    ...chunks,
  ];
  await sheets().append(tabTitle("slips"), [row]);
}

/** How many slips a customer has uploaded so far. */
export async function countSlips(customerId: string): Promise<number> {
  const [ids] = await sheets().batchGet([tabRange(tabTitle("slips"), "B:B")]);
  return ids.filter((r, i) => i > 0 && (r[0] ?? "") === customerId).length;
}

/** The image bytes of a slip, or null if there is no such slip. */
export async function readSlip(slipId: string): Promise<Buffer | null> {
  const tab = tabTitle("slips");
  const [ids] = await sheets().batchGet([tabRange(tab, "A:A")]);
  const index = ids.findIndex((r, i) => i > 0 && (r[0] ?? "") === slipId);
  if (index < 0) return null;
  const row = index + 1;
  const meta = SLIP_META_COLS.length;
  const [cells] = await sheets().batchGet([tabRange(tab, `A${row}:${colLetter(meta + 20)}${row}`)]);
  const line = cells[0] ?? [];
  if (line[0] !== slipId) return null; // the sheet changed between the two reads
  const count = parseCount(line[meta - 1]) ?? 0;
  const chunks = line.slice(meta, meta + count);
  if (count === 0 || chunks.length !== count) return null;
  return joinChunks(chunks);
}
