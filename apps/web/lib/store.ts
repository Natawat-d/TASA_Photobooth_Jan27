import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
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
  /** Customer id → how many slips they have uploaded. */
  slipCounts: Map<string, number>;
};

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

const CACHE_MS = 5_000;
/** A snapshot this recent may be used to find the row for a write. */
const WRITE_FRESH_MS = 1_500;
/** A note of a write is only acted on for this long. */
const NOTE_MAX_AGE_MS = 15_000;
/** Two servers' clocks may differ by up to this much. */
const CLOCK_SKEW_MS = 1_000;

/** The Slips tab is read by position: this is the column that holds the customer id. */
const SLIP_OWNER_COL = colLetter(SLIP_META_COLS.indexOf("customer_id"));

/**
 * What this server remembers about the sheet. Next.js loads this file twice in one server,
 * once for pages and once for API routes, so the memory lives on `globalThis`, where both
 * copies find the same object. Kept in module variables, a booking written by an API route
 * was missing from the page drawn next, for up to 5 seconds.
 */
type StoreState = {
  /** Names this server in the notes it hands out. */
  instance: string;
  api: SheetsApi | null;
  cache: Snapshot | null;
  /** The order number of the read that became the cache, and when that read began. */
  cacheRead: number;
  cacheReadStartedAt: number;
  inflight: Promise<Snapshot> | null;
  /** Goes up with every write, so a read that started before a write never becomes the cache. */
  generation: number;
  /** Goes up each time a read becomes the cache. */
  cachedReads: number;
  /** Goes up each time a read begins. */
  reads: number;
  /** How many writes this server has made, and when the last one finished. */
  writes: number;
  lastWriteAt: number;
  /** Notes from other servers that the cache is known to include. */
  covered: Set<string>;
  /** Reads under way because of a note, by note: requests carrying the same note share one. */
  forced: Map<string, Promise<Snapshot>>;
  /** The request being answered: the note it carried, and whether it has written. */
  scope: AsyncLocalStorage<RequestScope>;
};
type RequestScope = { note: string | undefined; wrote: boolean };

const STATE_KEY = Symbol.for("tasa.photobooth.store.v2");
const shared = globalThis as { [STATE_KEY]?: StoreState };
const state: StoreState = (shared[STATE_KEY] ??= {
  instance: randomUUID().slice(0, 8),
  api: null,
  cache: null,
  cacheRead: 0,
  cacheReadStartedAt: 0,
  inflight: null,
  generation: 0,
  cachedReads: 0,
  reads: 0,
  writes: 0,
  lastWriteAt: 0,
  covered: new Set(),
  forced: new Map(),
  scope: new AsyncLocalStorage(),
});

/** Replaces the spreadsheet connection. Used by tests. */
export function setSheetsApi(next: SheetsApi): void {
  state.api = next;
  state.writes = 0;
  state.lastWriteAt = 0;
  invalidate();
}

function sheets(): SheetsApi {
  if (!state.api) state.api = createRestSheets(googleFetch, requireEnv("SPREADSHEET_ID"));
  return state.api;
}

export function invalidate(): void {
  state.generation++;
  state.cache = null;
  state.inflight = null;
  state.covered.clear();
  state.forced.clear();
}

/**
 * A short note of this server's latest write: which server, which write, and when. The
 * browser carries it for a few seconds (see `route` in http.ts) so that whichever server
 * draws the next page knows a write has just happened. Empty before the first write.
 */
export function writeToken(): string {
  return state.writes ? `${state.instance}.${state.writes}.${state.lastWriteAt}` : "";
}

/** Runs `work` for a request that arrived carrying `note`: every read inside honours it. */
export function withWriteNote<T>(note: string | undefined, work: () => T): T {
  return state.scope.run({ note, wrote: false }, work);
}

/** Whether the request being answered (see `withWriteNote`) has written to the sheet. */
export function wroteHere(): boolean {
  return state.scope.getStore()?.wrote ?? false;
}

/**
 * The remembered copy of the sheet, if there is a recent one this request may use, without
 * ever reading the sheet. For refusing cheaply what a fresh read would refuse anyway.
 */
export function recentSnapshot(): Snapshot | null {
  const note = state.scope.getStore()?.note;
  return isBehind(note, foreignWrite(note)) ? null : freshCache();
}

const freshCache = () => (state.cache && Date.now() - state.cache.fetchedAt < CACHE_MS ? state.cache : null);

/** Whether the remembered copy may be missing the write behind a note from another server. */
function isBehind(note: string | undefined, writtenAt: number | null): boolean {
  return (
    writtenAt !== null &&
    !state.covered.has(note!) &&
    !(state.cache && state.cacheReadStartedAt >= writtenAt + CLOCK_SKEW_MS)
  );
}

/** When the write behind a note happened, if the note is from another server and still matters. */
function foreignWrite(note: string | undefined): number | null {
  if (!note || note.length > 80) return null;
  const match = /^([\w-]+)\.(\d+)\.(\d+)$/.exec(note);
  if (!match || match[1] === state.instance) return null;
  const now = Date.now();
  const at = Math.min(Number(match[3]), now);
  return now - at > NOTE_MAX_AGE_MS ? null : at;
}

/**
 * Reads the sheet. Without `fresh`, a copy up to 5 seconds old is reused, which keeps
 * page views and status polling inside Google's read quota. This server's own writes are
 * already in that copy (see `written`), so showing the result of a write needs no `fresh`.
 * Anything that decides who holds a slot, or finds a row to write to, must pass `fresh: true`.
 *
 * `after` is the note of a write the person has just made (see `writeToken`). When another
 * server made that write, the remembered copy is used only if it is known to include it:
 * read at least a second after the write, or read because of this same note.
 */
export async function loadSnapshot(opts: { fresh?: boolean; after?: string } = {}): Promise<Snapshot> {
  const note = opts.after ?? state.scope.getStore()?.note;
  const behind = !opts.fresh && isBehind(note, foreignWrite(note));
  if (behind) {
    // Everyone who arrives with this note while its read is under way shares that read.
    const shared = state.forced.get(note!);
    if (shared) return shared;
  } else if (!opts.fresh) {
    const cached = freshCache();
    if (cached) return cached;
    if (state.inflight) return state.inflight;
  }
  const startedIn = state.generation;
  const order = ++state.reads;
  const startedAt = Date.now();
  const reading = readAll().then((snap) => {
    // Reads can finish out of order: an older one never replaces a newer one.
    if (state.generation === startedIn && order > state.cacheRead) {
      state.cache = snap;
      state.cacheRead = order;
      state.cacheReadStartedAt = startedAt;
      state.cachedReads++;
      if (behind) {
        if (state.covered.size >= 500) state.covered.clear();
        state.covered.add(note!);
      }
    }
    return snap;
  });
  if (!opts.fresh) {
    state.inflight = reading;
    const clear = () => {
      if (state.inflight === reading) state.inflight = null;
    };
    reading.then(clear, clear);
  }
  if (behind) {
    state.forced.set(note!, reading);
    const drop = () => {
      if (state.forced.get(note!) === reading) state.forced.delete(note!);
    };
    reading.then(drop, drop);
  }
  return reading;
}

async function readAll(): Promise<Snapshot> {
  const [settingsRows, slotRows, staffRows, customerRows, claimRows, slipOwnerRows] = await sheets().batchGet([
    tabRange(tabTitle("settings")),
    tabRange(tabTitle("slots")),
    tabRange(tabTitle("staff")),
    tabRange(tabTitle("customers")),
    tabRange(tabTitle("bookings")),
    tabRange(tabTitle("slips"), `${SLIP_OWNER_COL}:${SLIP_OWNER_COL}`),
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

  const slipCounts = new Map<string, number>();
  slipOwnerRows.slice(1).forEach((r) => {
    const owner = r[0] ?? "";
    if (owner) slipCounts.set(owner, (slipCounts.get(owner) ?? 0) + 1);
  });

  return { fetchedAt: Date.now(), settings, slots, staff, customers, claims, customerCols, claimCols, slipCounts };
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

/**
 * Runs one write. When it has been saved, the snapshot in memory is brought up to date with
 * `apply` instead of being thrown away, so that showing the result costs no read of the sheet.
 *
 * `apply` returns a new snapshot (it must not change the one it is given, which other code
 * may hold), or null when it cannot tell what the sheet now holds: then the next read goes
 * to the sheet. `fetchedAt` is kept, so a write never makes old data look newer. If the
 * write fails, the sheet may or may not have changed, so the snapshot is dropped.
 */
async function written<T>(
  write: () => Promise<T>,
  apply: (cached: Snapshot, result: T) => Snapshot | null,
): Promise<T> {
  let result: T;
  try {
    result = await write();
  } catch (error) {
    invalidate();
    throw error;
  }
  // A read that began before this write may hold older data: it must not become the cache,
  // and nobody new may wait for it.
  state.generation++;
  state.inflight = null;
  state.forced.clear();
  state.writes++;
  state.lastWriteAt = Date.now();
  const request = state.scope.getStore();
  if (request) request.wrote = true;
  if (state.cache) state.cache = apply(state.cache, result);
  return result;
}

const byRow = (a: { row: number }, b: { row: number }) => a.row - b.row;

/** The snapshot with one more customer, kept or left out by the rules `readAll` follows. */
function withCustomer(cached: Snapshot, added: Customer | null): Snapshot | null {
  if (!added) return null; // the row it landed on is not known
  if (cached.customers.some((c) => c.id === added.id)) return cached; // a read has brought it in already
  const sameAccount = added.email ? cached.customers.find((c) => c.email === added.email) : undefined;
  if (sameAccount && sameAccount.row < added.row) return cached; // a second registration is ignored
  const others = sameAccount ? cached.customers.filter((c) => c !== sameAccount) : cached.customers;
  return { ...cached, customers: [...others, added].sort(byRow) };
}

function withClaim(cached: Snapshot, added: Claim | null): Snapshot | null {
  if (!added) return null;
  if (cached.claims.some((c) => c.claim_id === added.claim_id)) return cached;
  return { ...cached, claims: [...cached.claims, added].sort(byRow) };
}

export async function insertCustomer(fields: Omit<Customer, "row">, snap?: Snapshot): Promise<void> {
  const s = await forWrite(snap);
  const cells = toRow(fields, CUSTOMER_COLS, s.customerCols);
  await written(
    () => sheets().append(tabTitle("customers"), [cells]),
    // The record is taken from the cells that were written, as a read would take it.
    (cached, row) => withCustomer(cached, row > 0 ? rowToCustomer(cells, s.customerCols, row) : null),
  );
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
  await written(
    () => sheets().updateCells(tabTitle("customers"), current.row, cells),
    (cached) => {
      // Only these cells were written, so they are laid over the record the snapshot has:
      // a change another request saved to the same record a moment ago stays.
      const known = cached.customers.find((c) => c.id === id);
      const updated = known && rowToCustomer(toRow({ ...known, ...changes }, CUSTOMER_COLS, s.customerCols), s.customerCols, known.row);
      if (!updated) return null; // the snapshot has never seen this record
      return { ...cached, customers: cached.customers.map((c) => (c === known ? updated : c)) };
    },
  );
  return { ...current, ...changes };
}

export async function insertClaim(fields: Omit<Claim, "row">, snap?: Snapshot): Promise<void> {
  const s = await forWrite(snap);
  const cells = toRow(fields, CLAIM_COLS, s.claimCols);
  await written(
    () => sheets().append(tabTitle("bookings"), [cells]),
    (cached, row) => withClaim(cached, row > 0 ? rowToClaim(cells, s.claimCols, row) : null),
  );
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
  await written(
    () => sheets().updateCells(tabTitle("bookings"), current.row, cells),
    (cached) => {
      const known = cached.claims.find((c) => c.claim_id === claimId);
      const updated = known && rowToClaim(toRow({ ...known, ...changes }, CLAIM_COLS, s.claimCols), s.claimCols, known.row);
      if (!updated) return null;
      return { ...cached, claims: cached.claims.map((c) => (c === known ? updated : c)) };
    },
  );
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
  const readsBefore = state.cachedReads;
  await written(
    () => sheets().append(tabTitle("slips"), [row]),
    (cached) => {
      // A read that became the cache while the slip was being saved may or may not have
      // counted it already, and a count cannot tell: read again rather than guess.
      if (state.cachedReads !== readsBefore) return null;
      const slipCounts = new Map(cached.slipCounts);
      slipCounts.set(slip.customer_id, (slipCounts.get(slip.customer_id) ?? 0) + 1);
      return { ...cached, slipCounts };
    },
  );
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
