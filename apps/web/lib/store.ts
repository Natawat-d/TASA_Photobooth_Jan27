import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { requireEnv } from "./env";
import { googleFetch } from "./google";
import { CHOICE_KINDS, MAX_CHOICE_CHUNKS } from "./choices";
import {
  BAG_COLS,
  CHOICE_META_COLS,
  CLAIM_COLS,
  CLAIM_STATUSES,
  CUSTOMER_COLS,
  CUSTOMER_NUMBER_COLS,
  QUEUE_COLS,
  SALE_COLS,
  SLIP_META_COLS,
  STOCK_COLS,
  STATION_COLS,
  STATION_KINDS,
  headerIndex,
  tabTitle,
} from "./schema";
import { readOrderSlipStatus } from "./orderPay";
import { PRODUCTS, productOf, readProduct } from "./products";
import { parseBool, parseCount, parseSettings } from "./settings";
import { createRestSheets, colLetter, tabRange, type SheetsApi } from "./sheets";
import { chunkBase64, joinChunks } from "./slips";
import { normalizeDate, normalizeTime, nowIso } from "./time";
import type { Bag, BagStatus, Choice, ChoiceKind, Claim, ClaimStatus, Customer, QueueEntry, QuickSale, Settings, Slot, Station, StationKind, StockItem, StockMove } from "./types";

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
  /** The props and poses on offer, hidden ones included, in the order to show them. No pictures. */
  choices: Choice[];
  /** Everyone who has checked in, in the order they did: a queue number is a place in this list. */
  queue: QueueEntry[];
  /** The last row of the Queue tab that holds anything, so a new line's place can be told. */
  queueEnd: number;
  /**
   * The stations of the booth day as the sheet holds them, removed ones included. Empty until
   * the team changes something: see `liveStations` for the ones in use.
   */
  stations: Station[];
  /** Quick sales at the booth, voided ones too, in the order they were made. */
  sales?: QuickSale[];
  /** Stock received and corrections, in the order they were made. */
  stockMoves?: StockMove[];
  /** Bag drop-offs, cancelled ones too, in the order they were asked for. */
  bags?: Bag[];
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
/** The Choices tab is read by position too. Its details end here; the picture follows. */
const CHOICE_META_END = colLetter(CHOICE_META_COLS.length - 1);
const CHOICE_COL = Object.fromEntries(CHOICE_META_COLS.map((name, i) => [name, i])) as Record<(typeof CHOICE_META_COLS)[number], number>;
const QUEUE_END = colLetter(QUEUE_COLS.length - 1);
const STATION_END = colLetter(STATION_COLS.length - 1);
const SALE_END = colLetter(SALE_COLS.length - 1);
const STOCK_END = colLetter(STOCK_COLS.length - 1);
const BAG_END = colLetter(BAG_COLS.length - 1);
const BAG_COL = Object.fromEntries(BAG_COLS.map((name, i) => [name, i])) as Record<(typeof BAG_COLS)[number], number>;
const BAG_STATUSES: BagStatus[] = ["requested", "waiting", "rejected", "paid", "cancelled"];
const STOCK_ITEMS: StockItem[] = ["minimal_frame", "luxury_frame", "paper"];
const STATION_COL = Object.fromEntries(STATION_COLS.map((name, i) => [name, i])) as Record<(typeof STATION_COLS)[number], number>;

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
  const [settingsRows, slotRows, staffRows, customerRows, claimRows, slipOwnerRows, choiceRows, queueRows, stationRows, saleRows, stockRows, bagRows] = await sheets().batchGet([
    tabRange(tabTitle("settings")),
    tabRange(tabTitle("slots")),
    tabRange(tabTitle("staff")),
    tabRange(tabTitle("customers")),
    tabRange(tabTitle("bookings")),
    tabRange(tabTitle("slips"), `${SLIP_OWNER_COL}:${SLIP_OWNER_COL}`),
    tabRange(tabTitle("choices"), `A:${CHOICE_META_END}`),
    tabRange(tabTitle("queue"), `A:${QUEUE_END}`),
    tabRange(tabTitle("stations"), `A:${STATION_END}`),
    tabRange(tabTitle("sales"), `A:${SALE_END}`),
    tabRange(tabTitle("stock"), `A:${STOCK_END}`),
    tabRange(tabTitle("bags"), `A:${BAG_END}`),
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
    // A product the site does not know is left out, like a date it cannot read: guessing
    // would put a second slot on top of a studio one.
    const product = readProduct(r[slotCols.get("product")!]);
    if (!date || !time || !product || seen.has(`${product} ${date} ${time}`)) continue;
    seen.add(`${product} ${date} ${time}`);
    slots.push({ product, date, time, open: parseBool(r[slotCols.get("open")!] ?? "") });
  }
  // By time, and at the same time the studio before the outdoor session.
  slots.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || PRODUCTS.indexOf(a.product) - PRODUCTS.indexOf(b.product));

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
  const rounds = new Set<string>();
  customerRows.slice(1).forEach((r, i) => {
    const c = rowToCustomer(r, customerCols, i + 2);
    if (!c) return;
    if (c.round_of) {
      // A later round of someone: kept, unless the same round was started twice at once.
      const key = roundKey(c);
      if (rounds.has(key)) return;
      rounds.add(key);
    } else if (c.email) {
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

  const choices: Choice[] = [];
  choiceRows.slice(1).forEach((r, i) => {
    const c = rowToChoice(r, i + 2);
    if (c) choices.push(c);
  });
  choices.sort(byOrder);

  const queue: QueueEntry[] = [];
  queueRows.slice(1).forEach((r, i) => {
    const day = normalizeDate(r[0] ?? "");
    const customer_id = (r[1] ?? "").trim();
    if (day && customer_id) queue.push({ row: i + 2, day, customer_id });
  });

  return {
    fetchedAt: Date.now(),
    settings,
    slots,
    staff,
    customers,
    claims,
    customerCols,
    claimCols,
    slipCounts,
    choices,
    queue,
    queueEnd: queueRows.length,
    stations: toStations(stationRows.slice(1), 2),
    sales: toSales(saleRows.slice(1)),
    stockMoves: toStockMoves(stockRows.slice(1)),
    bags: toBags(bagRows.slice(1)),
  };
}

/** The Bags tab's rows, from row 2. A row without an id is skipped; an unknown status is a request. */
function toBags(rows: string[][]): Bag[] {
  const out: Bag[] = [];
  rows.forEach((r, i) => {
    const get = (name: (typeof BAG_COLS)[number]) => r[BAG_COL[name]] ?? "";
    const bag_id = get("bag_id").trim();
    if (!bag_id) return;
    const status = get("status").trim().toLowerCase() as BagStatus;
    const method = get("method").trim().toLowerCase();
    out.push({
      row: i + 2,
      bag_id,
      customer_id: get("customer_id").trim(),
      name: get("name"),
      phone: get("phone"),
      bags: Math.max(0, whole(get("bags"))),
      total: Math.max(0, whole(get("total"))),
      created_at: get("created_at"),
      status: BAG_STATUSES.includes(status) ? status : "requested",
      slip_id: get("slip_id").trim(),
      slip_at: get("slip_at"),
      reason: get("reason"),
      method: method === "cash" || method === "promptpay" ? method : "",
      decided_by: get("decided_by"),
      decided_at: get("decided_at"),
      ref_no: get("ref_no").trim(),
      dropped_at: get("dropped_at").trim(),
      dropped_by: get("dropped_by"),
      returned_at: get("returned_at").trim(),
      returned_by: get("returned_by"),
      cancelled_at: get("cancelled_at").trim(),
      cancelled_by: get("cancelled_by"),
      photo_id: get("photo_id").trim(),
    });
  });
  return out;
}

const bagCells = (b: Omit<Bag, "row">): string[] => BAG_COLS.map((name) => toCell(b[name]));

/** Adds a bag drop-off at the end of the Bags tab. The next read brings it in. */
export async function appendBag(bag: Omit<Bag, "row">): Promise<void> {
  await written(() => sheets().append(tabTitle("bags"), [bagCells(bag)]), () => null);
}

/** Changes some cells of a bag drop-off, on its own row. */
export async function patchBag(row: number, patch: Partial<Omit<Bag, "row" | "bag_id">>): Promise<void> {
  const cells = (Object.keys(patch) as (keyof typeof BAG_COL)[]).map((key) => ({ col: BAG_COL[key], value: toCell(patch[key as keyof typeof patch]) }));
  await written(() => sheets().updateCells(tabTitle("bags"), row, cells), () => null);
}

const whole = (cell: string | undefined) => {
  const n = Number((cell ?? "").trim());
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/** The Sales tab's rows, from row 2. A row without an id is skipped. */
function toSales(rows: string[][]): QuickSale[] {
  const out: QuickSale[] = [];
  rows.forEach((r, i) => {
    const sale_id = (r[0] ?? "").trim();
    if (!sale_id) return;
    out.push({
      row: i + 2,
      sale_id,
      at: r[1] ?? "",
      by: r[2] ?? "",
      minimal_frames: Math.max(0, whole(r[3])),
      luxury_frames: Math.max(0, whole(r[4])),
      extra_prints: Math.max(0, whole(r[5])),
      external_prints: Math.max(0, whole(r[6])),
      total: Math.max(0, whole(r[7])),
      method: (r[8] ?? "").trim() === "promptpay" ? "promptpay" : "cash",
      note: r[9] ?? "",
      void_at: (r[10] ?? "").trim(),
      void_by: r[11] ?? "",
    });
  });
  return out;
}

/** The Stock tab's rows, from row 2. A row with an unknown item or no amount is skipped. */
function toStockMoves(rows: string[][]): StockMove[] {
  const out: StockMove[] = [];
  rows.forEach((r, i) => {
    const item = (r[2] ?? "").trim() as StockItem;
    const qty = whole(r[3]);
    if (!STOCK_ITEMS.includes(item) || qty === 0) return;
    out.push({ row: i + 2, at: r[0] ?? "", by: r[1] ?? "", item, qty, note: r[4] ?? "" });
  });
  return out;
}

/** Adds a quick sale to the Sales tab. */
export async function appendSale(sale: Omit<QuickSale, "row">): Promise<void> {
  await written(
    () =>
      sheets().append(tabTitle("sales"), [
        [sale.sale_id, sale.at, sale.by, String(sale.minimal_frames), String(sale.luxury_frames), String(sale.extra_prints), String(sale.external_prints), String(sale.total), sale.method, sale.note, "", ""],
      ]),
    () => null,
  );
}

/** Marks a quick sale as voided, on its own row. */
export async function markSaleVoid(row: number, at: string, by: string): Promise<void> {
  await written(
    () => sheets().updateCells(tabTitle("sales"), row, [{ col: SALE_COLS.indexOf("void_at"), value: at }, { col: SALE_COLS.indexOf("void_by"), value: by }]),
    () => null,
  );
}

/** Adds a stock change to the Stock tab. */
export async function appendStock(move: Omit<StockMove, "row">): Promise<void> {
  await written(() => sheets().append(tabTitle("stock"), [[move.at, move.by, move.item, String(move.qty), move.note]]), () => null);
}

/** The stations in rows of cells, the first of them at `firstRow`. An id that comes twice counts once. */
function toStations(rows: string[][], firstRow: number): Station[] {
  const out: Station[] = [];
  const seen = new Set<string>();
  rows.forEach((cells, i) => {
    const s = rowToStation(cells, firstRow + i);
    if (!s || seen.has(s.id)) return;
    seen.add(s.id);
    out.push(s);
  });
  return out;
}

function rowToStation(cells: string[], row: number): Station | null {
  const get = (name: (typeof STATION_COLS)[number]) => cells[STATION_COL[name]] ?? "";
  const id = get("id").trim();
  if (!id) return null;
  const kind = get("kind").trim().toLowerCase();
  const sort = get("sort").trim() === "" ? NaN : Number(get("sort"));
  return {
    row,
    id,
    name: get("name").trim() || id,
    // People type into the sheet: a kind the site does not know is a plain step.
    kind: (STATION_KINDS as readonly string[]).includes(kind) ? (kind as StationKind) : "step",
    // Without a number it goes after the numbered ones, in the order of the rows.
    sort: Number.isFinite(sort) ? sort : 1_000_000 + row,
    // Only a clear "no" removes a station: a blank left by a person keeps it.
    active: get("active").trim() === "" ? true : parseBool(get("active")),
    created_at: get("created_at"),
    updated_at: get("updated_at"),
    product: ((p) => (p === "studio" || p === "outdoor" ? p : ""))(get("product").trim().toLowerCase()),
  };
}

const byOrder = (a: Choice, b: Choice) => a.sort - b.sort || a.row - b.row;

function rowToChoice(cells: string[], row: number): Choice | null {
  const get = (name: (typeof CHOICE_META_COLS)[number]) => cells[CHOICE_COL[name]] ?? "";
  const id = get("id").trim();
  const kind = get("kind").trim().toLowerCase() as ChoiceKind;
  if (!id || !CHOICE_KINDS.includes(kind)) return null;
  return {
    row,
    id,
    kind,
    name: get("name").trim(),
    active: parseBool(get("active")),
    sort: parseCount(get("sort")) ?? 0,
    created_at: get("created_at"),
    updated_at: get("updated_at"),
    // A picture is there only when both its size and its pieces are noted.
    bytes: (parseCount(get("chunks")) ?? 0) > 0 ? (parseCount(get("bytes")) ?? 0) : 0,
  };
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
  out.pay_status = readOrderSlipStatus(get("pay_status"));
  // An empty cell (every row from before rounds) is a first round.
  const round = Number(out.round);
  out.round = out.round_of && round >= 2 ? Math.floor(round) : 1;
  if (out.round === 1) out.round_of = "";
  out.test = String(out.test).trim().toLowerCase() === "yes" ? "yes" : "";
  const product = String(out.product).trim().toLowerCase();
  out.product = product === "studio" || product === "outdoor" ? product : "";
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
  return { ...(out as unknown as Claim), claim_id, product: productOf(get("product")), date, time, status, customer_id: get("customer_id").trim() };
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
/** Which person and which round a later-round row is. */
const roundKey = (c: Pick<Customer, "round_of" | "round">) => `${c.round_of}#${c.round}`;

/** The snapshot with one more customer, kept or left out by the rules `readAll` follows. */
function withCustomer(cached: Snapshot, added: Customer | null): Snapshot | null {
  if (!added) return null; // the row it landed on is not known
  if (cached.customers.some((c) => c.id === added.id)) return cached; // a read has brought it in already
  if (added.round_of) {
    const same = cached.customers.find((c) => c.round_of && roundKey(c) === roundKey(added));
    if (same && same.row < added.row) return cached; // the same round started twice: the first counts
    const others = same ? cached.customers.filter((c) => c !== same) : cached.customers;
    return { ...cached, customers: [...others, added].sort(byRow) };
  }
  const sameAccount = added.email ? cached.customers.find((c) => c.email === added.email && !c.round_of) : undefined;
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

/** The cells that hold a picture: its size, how many pieces, then the pieces, with blanks to the end. */
function imageCells(image: Buffer): string[] {
  const chunks = chunkBase64(image.toString("base64"));
  return [String(image.length), String(chunks.length), ...chunks, ...new Array<string>(MAX_CHOICE_CHUNKS - chunks.length).fill("")];
}

/** Adds a prop or pose, with its picture if it has one. */
export async function insertChoice(
  fields: Pick<Choice, "id" | "kind" | "name" | "active" | "sort" | "created_at"> & { image: Buffer | null },
): Promise<void> {
  const meta = [fields.id, fields.kind, fields.name, fields.active ? "yes" : "no", String(fields.sort), fields.created_at, fields.created_at];
  const cells = [...meta, ...(fields.image ? imageCells(fields.image) : ["0", "0"])];
  await written(
    () => sheets().append(tabTitle("choices"), [cells]),
    (cached, row) => {
      const added = row > 0 ? rowToChoice(cells, row) : null;
      if (!added) return null; // the row it landed on is not known
      if (cached.choices.some((c) => c.id === added.id)) return cached;
      return { ...cached, choices: [...cached.choices, added].sort(byOrder) };
    },
  );
}

/** Changes a prop or pose: its name, whether it is shown, or its picture. */
export async function patchChoice(
  id: string,
  patch: { name?: string; active?: boolean; image?: Buffer },
  snap?: Snapshot,
): Promise<Choice> {
  const s = await forWrite(snap);
  const current = s.choices.find((c) => c.id === id);
  if (!current) throw new NotFoundError(`Choice ${id} not found`);
  const updated_at = nowIso();
  const cells: { col: number; value: string }[] = [{ col: CHOICE_COL.updated_at, value: updated_at }];
  if (patch.name !== undefined) cells.push({ col: CHOICE_COL.name, value: patch.name });
  if (patch.active !== undefined) cells.push({ col: CHOICE_COL.active, value: patch.active ? "yes" : "no" });
  // Every picture cell is written, so nothing of a larger picture stays behind a smaller one.
  if (patch.image) imageCells(patch.image).forEach((value, i) => cells.push({ col: CHOICE_COL.bytes + i, value }));
  const changes: Partial<Choice> = { updated_at };
  if (patch.name !== undefined) changes.name = patch.name;
  if (patch.active !== undefined) changes.active = patch.active;
  if (patch.image) changes.bytes = patch.image.length;
  await written(
    () => sheets().updateCells(tabTitle("choices"), current.row, cells),
    (cached) => {
      const known = cached.choices.find((c) => c.id === id);
      if (!known) return null;
      return { ...cached, choices: cached.choices.map((c) => (c === known ? { ...known, ...changes } : c)) };
    },
  );
  return { ...current, ...changes };
}

/** The picture of every choice that has one, read from the sheet in one request. */
export async function readChoiceImages(): Promise<Map<string, { updated_at: string; bytes: Buffer }>> {
  const [rows] = await sheets().batchGet([tabRange(tabTitle("choices"))]);
  const meta = CHOICE_META_COLS.length;
  const out = new Map<string, { updated_at: string; bytes: Buffer }>();
  for (const line of rows.slice(1)) {
    const id = (line[CHOICE_COL.id] ?? "").trim();
    const count = parseCount(line[CHOICE_COL.chunks]) ?? 0;
    const chunks = line.slice(meta, meta + count);
    if (!id || count === 0 || chunks.length !== count || out.has(id)) continue;
    out.set(id, { updated_at: line[CHOICE_COL.updated_at] ?? "", bytes: joinChunks(chunks) });
  }
  return out;
}

/**
 * Notes that a customer checked in on a day. Lines are added at the end of the Queue tab, and
 * the sheet saves them in the order they arrive, so two desks checking people in at the same
 * moment still get two different places, and so two different queue numbers.
 */
/** Adds a line to the Log tab. The site never reads the log, so nothing it remembers changes. */
export async function appendLog(line: { actor: string; customer_id: string; name: string; round: number; action: string; before: string }): Promise<void> {
  await sheets().append(tabTitle("log"), [[nowIso(), line.actor, line.customer_id, line.name, String(line.round), line.action, line.before]]);
}

/**
 * Writes `yes` or `no` in the `open` cell of one slot's row in the Slots tab: the first row that
 * reads as that session, day and time (the one the site uses). Returns false when there is none.
 */
export async function writeSlotOpen(key: Pick<Slot, "product" | "date" | "time">, open: boolean): Promise<boolean> {
  const [rows = []] = await sheets().batchGet([tabRange(tabTitle("slots"))]);
  const cols = headerIndex("slots", rows[0]);
  const at = rows.findIndex(
    (r, i) =>
      i > 0 &&
      normalizeDate(r[cols.get("date")!] ?? "") === key.date &&
      normalizeTime(r[cols.get("time")!] ?? "") === key.time &&
      readProduct(r[cols.get("product")!]) === key.product,
  );
  if (at < 1) return false;
  await written(
    () => sheets().updateCells(tabTitle("slots"), at + 1, [{ col: cols.get("open")!, value: open ? "yes" : "no" }]),
    (cached) => ({
      ...cached,
      slots: cached.slots.map((x) => (x.product === key.product && x.date === key.date && x.time === key.time ? { ...x, open } : x)),
    }),
  );
  return true;
}

/** The whole Log tab, header first, for the download. The site never reads it otherwise. */
export async function readLog(): Promise<string[][]> {
  const [rows] = await sheets().batchGet([tabRange(tabTitle("log"))]);
  return rows ?? [];
}

export async function appendQueue(day: string, customerId: string): Promise<void> {
  await written(
    () => sheets().append(tabTitle("queue"), [[day, customerId, nowIso()]]),
    // The line's place is known only when it landed right after the last line this server
    // has seen. Anywhere else, someone else checked in meanwhile: read again rather than guess.
    (cached, row) =>
      row === cached.queueEnd + 1
        ? { ...cached, queue: [...cached.queue, { row, day, customer_id: customerId }], queueEnd: row }
        : null,
  );
}

const stationCells = (s: Omit<Station, "row">): string[] => [s.id, s.name, s.kind, String(s.sort), s.active ? "yes" : "no", s.created_at, s.updated_at, s.product];

/** Adds stations at the end of the Stations tab, all in one request. */
export async function insertStations(list: Omit<Station, "row">[]): Promise<void> {
  const rows = list.map(stationCells);
  await written(
    () => sheets().append(tabTitle("stations"), rows),
    (cached, first) => {
      if (!(first > 0)) return null; // the rows they landed on are not known
      const known = new Set(cached.stations.map((s) => s.id));
      const added = toStations(rows, first).filter((s) => !known.has(s.id));
      return { ...cached, stations: [...cached.stations, ...added].sort(byRow) };
    },
  );
}

/** Changes a station: its name, its place in the order, or whether it is in use. */
export async function patchStation(
  id: string,
  patch: { name?: string; sort?: number; active?: boolean; product?: Station["product"] },
  snap?: Snapshot,
): Promise<Station> {
  const s = await forWrite(snap);
  const current = s.stations.find((x) => x.id === id);
  if (!current) throw new NotFoundError(`Station ${id} not found`);
  const changes: Partial<Station> = { updated_at: nowIso() };
  if (patch.name !== undefined) changes.name = patch.name;
  if (patch.sort !== undefined) changes.sort = patch.sort;
  if (patch.active !== undefined) changes.active = patch.active;
  if (patch.product !== undefined) changes.product = patch.product;
  const next = { ...current, ...changes };
  const all = stationCells(next);
  const cells = (Object.keys(changes) as (keyof typeof STATION_COL)[]).map((key) => ({ col: STATION_COL[key], value: all[STATION_COL[key]] }));
  await written(
    () => sheets().updateCells(tabTitle("stations"), current.row, cells),
    (cached) => {
      const known = cached.stations.find((x) => x.id === id);
      if (!known) return null;
      return { ...cached, stations: cached.stations.map((x) => (x === known ? { ...known, ...changes } : x)) };
    },
  );
  return next;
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
