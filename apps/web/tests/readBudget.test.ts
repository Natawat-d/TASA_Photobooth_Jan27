import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { DELETE as releaseRoute, POST as bookRoute } from "@/app/api/book/route";
import { POST as registerRoute } from "@/app/api/register/route";
import { POST as slipRoute } from "@/app/api/slip/route";
import { PATCH as staffCustomerRoute } from "@/app/api/staff/customers/[id]/route";
import { POST as walkInRoute } from "@/app/api/staff/customers/route";
import { POST as emailRoute } from "@/app/api/staff/email/route";
import { liveClaimOf } from "@/lib/booking";
import { CLAIM_COLS, CUSTOMER_COLS, TABS } from "@/lib/schema";
import {
  MAX_SLIPS_PER_CUSTOMER,
  ServiceError,
  approveClaim,
  bookSlot,
  progress,
  register,
  saveOrder,
  staffReserve,
  submitSlip,
} from "@/lib/service";
import {
  insertClaim,
  insertCustomer,
  insertSlip,
  invalidate,
  loadSnapshot,
  patchClaim,
  patchCustomer,
  setSheetsApi,
} from "@/lib/store";
import type { MyView, StaffCustomer } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";
import { makeClaim, makeCustomer } from "./factories";

// Only the sign-in cookie is replaced. The routes, the session rules and the store are the real ones.
const signedIn = vi.hoisted(() => ({ email: "" }));
vi.mock("@/auth", () => ({
  auth: async () => (signedIn.email ? { user: { email: signedIn.email, name: "" } } : null),
}));
// No email leaves the tests: sending is replaced by "it was sent".
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  sendMail: async () => ({ sent: true, dryRun: false }),
}));

const T0 = new Date("2027-01-10T10:00:00+07:00");
const DAY = "2027-01-20";
const STAFF = "staff@example.com";

let sheet: FakeSheets;

const details = (name: string) => ({
  name,
  student_id: "125841",
  program: "Master's degree",
  photo_email: `${name.toLowerCase()}@personal.example`,
  whatsapp: "+66812345678",
  minimal_frames: 0,
  luxury_frames: 0,
  extra_prints: 0,
  notes: "",
});

function jpeg(bytes = 20_000): string {
  const b = randomBytes(bytes);
  b[0] = 0xff;
  b[1] = 0xd8;
  b[2] = 0xff;
  return `data:image/jpeg;base64,${b.toString("base64")}`;
}

const signUp = (name: string) => register(`${name.toLowerCase()}@example.com`, details(name));

const person = (id: string, email: string, over = {}) => {
  const { row: _row, ...rest } = makeCustomer({ id, email, pass_code: `pass-${id}`, ...over });
  return rest;
};

const booking = (claim_id: string, customer_id: string, over = {}) => {
  const { row: _row, ...rest } = makeClaim({ claim_id, customer_id, ...over });
  return rest;
};

const slip = (slip_id: string, customer_id: string) => ({
  slip_id,
  customer_id,
  claim_id: "b1",
  created_at: "2027-01-10T10:00:00+07:00",
  bytes: randomBytes(500),
});

const order = { all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 199 };

/** A record as a row of the sheet. Used to put in what another server (or a person) saved. */
const cellsOf = (cols: readonly string[], record: object) =>
  cols.map((col) => String((record as Record<string, unknown>)[col] ?? ""));

/** Changes one cell behind the app's back, as another server would. */
function setCell(tab: string, row: number, header: string, value: string): void {
  const rows = sheet.tabs.get(tab)!;
  rows[row - 1][rows[0].indexOf(header)] = value;
}

const seconds = (n: number) => vi.setSystemTime(new Date(Date.now() + n * 1000));

/** How many times the sheet was read while `run` ran. */
async function readsDuring(run: () => Promise<unknown>): Promise<number> {
  const before = sheet.reads;
  await run();
  return sheet.reads - before;
}

/** The snapshot in memory must be exactly what reading the sheet now gives, and cost no read. */
async function expectCacheIsTheSheet(): Promise<void> {
  const before = sheet.reads;
  const cached = await loadSnapshot();
  expect(sheet.reads, "the cached snapshot was thrown away, so this read went to the sheet").toBe(before);
  const fresh = await loadSnapshot({ fresh: true });
  expect(cached.customers).toEqual(fresh.customers);
  expect(cached.claims).toEqual(fresh.claims);
  expect(Object.fromEntries(cached.slipCounts)).toEqual(Object.fromEntries(fresh.slipCounts));
}

async function caught(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (error) {
    return error;
  }
  return null;
}

/**
 * Holds back the answer of the next read (or append). `reached` resolves once that call has
 * done its work in the sheet: the read has collected its data, the row is in the tab.
 */
function holdNext(op: "read" | "append") {
  let reach!: () => void;
  let release!: () => void;
  const reached = new Promise<void>((resolve) => (reach = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  sheet.after = (call) => {
    if (call.op !== op) return;
    sheet.after = null;
    reach();
    return released;
  };
  return { reached, release };
}
const holdNextRead = () => holdNext("read");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  sheet = new FakeSheets();
  for (const time of ["08:30", "08:45", "09:00"]) sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  setSheetsApi(sheet);
  signedIn.email = "";
});

afterEach(() => {
  vi.useRealTimers();
});

// ── step 4: the budget ──────────────────────────────────────────────────────

describe("sheet reads for one action: the service call, then the cached read a route makes for its reply", () => {
  it("registering a new person: 1 read", async () => {
    const reads = await readsDuring(async () => {
      await register("mya@example.com", details("Mya"));
      const snap = await loadSnapshot();
      expect(snap.customers.map((c) => [c.email, c.name, c.row])).toEqual([["mya@example.com", "Mya", 2]]);
    });
    expect(reads).toBeLessThanOrEqual(1);
    await expectCacheIsTheSheet();
  });

  it("changing the details of someone already registered: 1 read", async () => {
    await signUp("Mya");
    seconds(10);
    const reads = await readsDuring(async () => {
      await register("mya@example.com", { ...details("Mya"), whatsapp: "0899990000" });
      expect((await loadSnapshot()).customers[0].whatsapp).toBe("0899990000");
    });
    expect(reads).toBeLessThanOrEqual(1);
    await expectCacheIsTheSheet();
  });

  it("booking a first slot: 2 reads", async () => {
    const mya = await signUp("Mya");
    seconds(10);
    const reads = await readsDuring(async () => {
      expect((await bookSlot(mya.id, DAY, "08:30", mya.email)).ok).toBe(true);
      const snap = await loadSnapshot();
      expect(liveClaimOf(snap.claims, mya.id, Date.now())?.time).toBe("08:30");
    });
    expect(reads).toBeLessThanOrEqual(2);
    await expectCacheIsTheSheet();
  });

  it("changing to another slot, with one old booking to release: 2 reads", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    seconds(10);
    const reads = await readsDuring(async () => {
      expect((await bookSlot(mya.id, DAY, "08:45", mya.email)).ok).toBe(true);
      const snap = await loadSnapshot();
      expect(liveClaimOf(snap.claims, mya.id, Date.now())?.time).toBe("08:45");
      expect(snap.claims.map((c) => [c.time, c.status])).toEqual([
        ["08:30", "released"],
        ["08:45", "held"],
      ]);
    });
    expect(reads).toBeLessThanOrEqual(2);
    await expectCacheIsTheSheet();
  });

  it("uploading a slip: 2 reads", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    seconds(10);
    const reads = await readsDuring(async () => {
      await submitSlip(mya.id, jpeg());
      const snap = await loadSnapshot();
      expect(liveClaimOf(snap.claims, mya.id, Date.now())?.status).toBe("submitted");
    });
    expect(reads).toBeLessThanOrEqual(2);
    expect((await loadSnapshot()).slipCounts.get(mya.id)).toBe(1);
    await expectCacheIsTheSheet();
  });

  it("a staff progress step: 1 read", async () => {
    const mya = await signUp("Mya");
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);
    seconds(10);
    const reads = await readsDuring(async () => {
      await progress(mya.id, "arrive", STAFF);
      expect((await loadSnapshot()).customers[0].arrived_at).toBe("2027-01-10T10:00:10+07:00");
    });
    expect(reads).toBeLessThanOrEqual(1);
    await expectCacheIsTheSheet();
  });

  it("saving an order: 1 read", async () => {
    const mya = await signUp("Mya");
    seconds(10);
    const reads = await readsDuring(async () => {
      await saveOrder(mya.id, order, STAFF);
      expect((await loadSnapshot()).customers[0]).toMatchObject({ balance_due: 299, balance_paid: 199, o_all_prints: 1 });
    });
    expect(reads).toBeLessThanOrEqual(1);
    await expectCacheIsTheSheet();
  });

  it("the whole journey still fits when every call to the sheet takes 800 ms", async () => {
    // Measured on the real sheet: a read takes about 0.7 s and saving a slip about 1.2 s.
    sheet.after = () => void vi.setSystemTime(new Date(Date.now() + 800));
    const spent: Record<string, number> = {};
    let id = "";
    spent.register = await readsDuring(async () => {
      id = (await register("mya@example.com", details("Mya"))).id;
      await loadSnapshot();
    });
    spent.book = await readsDuring(async () => {
      await bookSlot(id, DAY, "08:30", "mya@example.com");
      await loadSnapshot();
    });
    spent.change = await readsDuring(async () => {
      await bookSlot(id, DAY, "08:45", "mya@example.com");
      await loadSnapshot();
    });
    spent.slip = await readsDuring(async () => {
      await submitSlip(id, jpeg());
      await loadSnapshot();
    });
    spent.approve = await readsDuring(async () => {
      await approveClaim(liveClaimOf((await loadSnapshot()).claims, id, Date.now())!.claim_id, STAFF);
      await loadSnapshot();
    });
    spent.arrive = await readsDuring(async () => {
      await progress(id, "arrive", STAFF);
      await loadSnapshot();
    });
    spent.order = await readsDuring(async () => {
      await saveOrder(id, order, STAFF);
      await loadSnapshot();
    });
    expect(spent).toEqual({ register: 1, book: 2, change: 2, slip: 2, approve: 1, arrive: 1, order: 1 });
    sheet.after = null;
    await expectCacheIsTheSheet();
  });
});

// ── step 3: the routes themselves ───────────────────────────────────────────

describe("sheet reads for one request, through the real route handlers", () => {
  const request = (path: string, body?: unknown, method = "POST") =>
    new Request(`http://localhost${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });

  async function answer<T>(res: Response): Promise<T> {
    const body = (await res.json()) as T;
    expect(res.status, JSON.stringify(body)).toBe(200);
    return body;
  }

  const param = (id: string) => ({ params: Promise.resolve({ id }) });

  /** As when the person has just looked at a page: this server read the sheet a moment ago. */
  const warm = () => loadSnapshot();
  /** As when nobody has used this server for a while. */
  const cold = () => seconds(10);

  it("POST /api/register replies with the new record after 1 read", async () => {
    signedIn.email = "mya@example.com";
    let view!: MyView;
    const reads = await readsDuring(async () => {
      view = await answer<MyView>(await registerRoute(request("/api/register", { ...details("Mya"), consent: true })));
    });
    expect(view.customer?.name).toBe("Mya");
    expect(view.status).toBe("registered");
    expect(reads).toBe(1);
    await expectCacheIsTheSheet();
  });

  it("POST /api/book replies with the held slot after 2 reads, or 3 when the server's copy had expired", async () => {
    signedIn.email = "mya@example.com";
    await signUp("Mya");
    await warm();
    let view!: MyView;
    const first = await readsDuring(async () => {
      view = await answer<MyView>(await bookRoute(request("/api/book", { date: DAY, time: "08:30" })));
    });
    expect(view.booking).toMatchObject({ time: "08:30", status: "held" });
    expect(view.status).toBe("slot_held");
    expect(first).toBe(2);
    await expectCacheIsTheSheet();

    await warm();
    const change = await readsDuring(async () => {
      view = await answer<MyView>(await bookRoute(request("/api/book", { date: DAY, time: "08:45" })));
    });
    expect(view.booking).toMatchObject({ time: "08:45", status: "held" });
    expect(change).toBe(2);
    await expectCacheIsTheSheet();

    cold();
    const afterAWhile = await readsDuring(async () => {
      view = await answer<MyView>(await bookRoute(request("/api/book", { date: DAY, time: "09:00" })));
    });
    expect(view.booking?.time).toBe("09:00");
    expect(afterAWhile).toBe(3);
  });

  it("DELETE /api/book replies with no booking after 1 read", async () => {
    signedIn.email = "mya@example.com";
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    await warm();
    let view!: MyView;
    const reads = await readsDuring(async () => {
      view = await answer<MyView>(await releaseRoute());
    });
    expect(view.booking).toBeNull();
    expect(view.status).toBe("registered");
    expect(reads).toBe(1);
    await expectCacheIsTheSheet();
  });

  it("POST /api/slip replies with the slip waiting after 2 reads, or 3 when the server's copy had expired", async () => {
    signedIn.email = "mya@example.com";
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    await warm();
    let view!: MyView;
    const reads = await readsDuring(async () => {
      view = await answer<MyView>(await slipRoute(request("/api/slip", { image: jpeg() })));
    });
    expect(view.status).toBe("slip_submitted");
    expect(view.booking?.slip_id).not.toBe("");
    expect(reads).toBe(2);
    await expectCacheIsTheSheet();

    cold();
    const afterAWhile = await readsDuring(async () => {
      await answer<MyView>(await slipRoute(request("/api/slip", { image: jpeg() })));
    });
    expect(afterAWhile).toBe(3);
  });

  it("PATCH /api/staff/customers/[id] replies with the step or the order after 1 read", async () => {
    const mya = await signUp("Mya");
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);
    signedIn.email = STAFF;
    await warm();
    let body!: { customer: StaffCustomer };
    const step = await readsDuring(async () => {
      body = await answer(
        await staffCustomerRoute(request("/x", { progress: { action: "arrive" } }, "PATCH"), param(mya.id)),
      );
    });
    expect(body.customer.status).toBe("arrived");
    expect(step).toBe(1);
    await expectCacheIsTheSheet();

    await warm();
    const saved = await readsDuring(async () => {
      body = await answer(await staffCustomerRoute(request("/x", { order }, "PATCH"), param(mya.id)));
    });
    expect(body.customer.balance).toMatchObject({ due: 199 }); // 299 less the deposit
    expect(body.customer.balance_paid).toBe(199);
    expect(saved).toBe(1);
    await expectCacheIsTheSheet();
  });

  it("POST /api/staff/customers replies with the walk-in without a read of its own", async () => {
    signedIn.email = STAFF;
    await warm();
    let body!: { customer: StaffCustomer };
    const reads = await readsDuring(async () => {
      body = await answer(await walkInRoute(request("/x", { ...details("Namfon"), email: "" })));
    });
    expect(body.customer.source).toBe("walk-in");
    expect(reads).toBe(1); // addWalkIn's check before it writes
    await expectCacheIsTheSheet();
  });

  it("POST /api/staff/email records the send and replies after 1 read", async () => {
    const mya = await signUp("Mya");
    signedIn.email = STAFF;
    await warm();
    let body!: { sent: boolean; customer: StaffCustomer };
    const reads = await readsDuring(async () => {
      body = await answer(
        await emailRoute(
          request("/x", { customer_id: mya.id, to: "mya@personal.example", subject: "Your photos", body: "Here they are." }),
        ),
      );
    });
    expect(body.sent).toBe(true);
    expect(body.customer.photo_email_sent_by).toBe(STAFF);
    expect(reads).toBe(1);
    await expectCacheIsTheSheet();
  });
});

// ── step 1: the write-through cache ─────────────────────────────────────────

describe("a write brings the snapshot in memory up to date instead of throwing it away", () => {
  it("patchCustomer: the change shows with no further read, and the snapshot is no newer than its read", async () => {
    await insertCustomer(person("c1", "a@example.com"));
    await insertCustomer(person("c2", "b@example.com"));
    const read = await loadSnapshot({ fresh: true });
    seconds(1);
    const reads = sheet.reads;

    await patchCustomer("c2", { whatsapp: "0899990000", extra_prints: 3 }, read);
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(cached.customers.find((c) => c.id === "c2")).toMatchObject({ whatsapp: "0899990000", extra_prints: 3, row: 3 });
    expect(cached.fetchedAt).toBe(read.fetchedAt);
    // the snapshot someone already holds is left as it was
    expect(read.customers.find((c) => c.id === "c2")?.whatsapp).toBe("+66812345678");
    await expectCacheIsTheSheet();
  });

  it("patchClaim: the change shows with no further read", async () => {
    await insertClaim(booking("b1", "c1"));
    await insertClaim(booking("b2", "c2", { time: "08:45" }));
    const read = await loadSnapshot({ fresh: true });
    seconds(1);
    const reads = sheet.reads;

    await patchClaim("b1", { status: "confirmed", decided_by: STAFF, hold_until: "" }, read);
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(cached.claims.map((c) => [c.claim_id, c.status, c.decided_by, c.row])).toEqual([
      ["b1", "confirmed", STAFF, 2],
      ["b2", "held", "", 3],
    ]);
    expect(cached.fetchedAt).toBe(read.fetchedAt);
    expect(read.claims[0].status).toBe("held");
    await expectCacheIsTheSheet();
  });

  it("insertCustomer: the new record shows, on the row it landed on, with no further read", async () => {
    await insertCustomer(person("c1", "a@example.com"));
    const read = await loadSnapshot({ fresh: true });
    seconds(1);
    const reads = sheet.reads;

    await insertCustomer(person("c2", "B@Example.com", { whatsapp: "0812345678", extra_prints: 2 }), read);
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(cached.customers.map((c) => [c.id, c.email, c.row])).toEqual([
      ["c1", "a@example.com", 2],
      ["c2", "b@example.com", 3],
    ]);
    expect(cached.customers[1]).toMatchObject({ whatsapp: "0812345678", extra_prints: 2 });
    expect(cached.fetchedAt).toBe(read.fetchedAt);
    expect(read.customers.length).toBe(1);
    await expectCacheIsTheSheet();
  });

  it("insertCustomer: a second row for an email already there is left out, as a read leaves it out", async () => {
    await insertCustomer(person("c1", "a@example.com", { name: "First" }));
    const read = await loadSnapshot({ fresh: true });
    const reads = sheet.reads;
    await insertCustomer(person("c2", "A@Example.com", { name: "Second" }), read);
    expect((await loadSnapshot()).customers.map((c) => c.name)).toEqual(["First"]);
    expect(sheet.reads).toBe(reads);
    await expectCacheIsTheSheet();
  });

  it("insertCustomer: every walk-in is kept, though none has a sign-in email", async () => {
    const read = await loadSnapshot({ fresh: true });
    const reads = sheet.reads;
    await insertCustomer(person("w1", "", { source: "walk-in" }), read);
    await insertCustomer(person("w2", "", { source: "walk-in" }), read);
    expect((await loadSnapshot()).customers.map((c) => [c.id, c.row])).toEqual([
      ["w1", 2],
      ["w2", 3],
    ]);
    expect(sheet.reads).toBe(reads);
    await expectCacheIsTheSheet();
  });

  it("insertClaim: the new booking shows, on the row it landed on, with no further read", async () => {
    await insertClaim(booking("b1", "c1"));
    const read = await loadSnapshot({ fresh: true });
    seconds(1);
    const reads = sheet.reads;

    await insertClaim(booking("b2", "c2", { time: "08:45" }), read);
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(cached.claims.map((c) => [c.claim_id, c.time, c.row])).toEqual([
      ["b1", "08:30", 2],
      ["b2", "08:45", 3],
    ]);
    expect(cached.fetchedAt).toBe(read.fetchedAt);
    expect(read.claims.length).toBe(1);
    await expectCacheIsTheSheet();
  });

  it("insertSlip: the customer's slip count goes up with no further read", async () => {
    await insertSlip(slip("s1", "c1"));
    const read = await loadSnapshot({ fresh: true });
    const reads = sheet.reads;

    await insertSlip(slip("s2", "c1"));
    await insertSlip(slip("s3", "c2"));
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(Object.fromEntries(cached.slipCounts)).toEqual({ c1: 2, c2: 1 });
    expect(Object.fromEntries(read.slipCounts)).toEqual({ c1: 1 });
    await expectCacheIsTheSheet();
  });

  it("a write does not make an old snapshot look new: it still runs out 5 seconds after it was read", async () => {
    await insertCustomer(person("c1", "a@example.com"));
    const read = await loadSnapshot({ fresh: true });
    seconds(1);
    await patchCustomer("c1", { whatsapp: "0899990000" }, read);
    const reads = sheet.reads;

    seconds(3.9); // 4.9 s after the read
    await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    seconds(0.2); // 5.1 s after the read, 4.1 s after the write
    await loadSnapshot();
    expect(sheet.reads).toBe(reads + 1);
  });

  it("when the sheet does not say which row an append landed on, the snapshot is dropped and read again", async () => {
    class RowUnknown extends FakeSheets {
      async append(tab: string, rows: string[][]): Promise<number> {
        await super.append(tab, rows);
        return 0;
      }
    }
    sheet = new RowUnknown();
    setSheetsApi(sheet);

    let read = await loadSnapshot({ fresh: true });
    let reads = sheet.reads;
    await insertCustomer(person("c1", "a@example.com"), read);
    expect((await loadSnapshot()).customers.map((c) => [c.id, c.row])).toEqual([["c1", 2]]);
    expect(sheet.reads).toBe(reads + 1);

    read = await loadSnapshot({ fresh: true });
    reads = sheet.reads;
    await insertClaim(booking("b1", "c1"), read);
    expect((await loadSnapshot()).claims.map((c) => [c.claim_id, c.row])).toEqual([["b1", 2]]);
    expect(sheet.reads).toBe(reads + 1);
  });

  it("when a write fails the snapshot is dropped, because the sheet may or may not have changed", async () => {
    await insertCustomer(person("c1", "a@example.com"));
    const read = await loadSnapshot({ fresh: true });
    const reads = sheet.reads;
    sheet.after = (call) => {
      if (call.op === "update") throw new Error("the reply was lost");
    };
    await expect(patchCustomer("c1", { whatsapp: "0899990000" }, read)).rejects.toThrow("the reply was lost");
    sheet.after = null;

    const next = await loadSnapshot();
    expect(sheet.reads).toBe(reads + 1);
    expect(next.customers[0].whatsapp).toBe("0899990000"); // it had been saved after all
  });

  it("a cached read that was on its way before a write cannot put older data back", async () => {
    await insertCustomer(person("c1", "a@example.com", { name: "Old name" }));
    await loadSnapshot({ fresh: true });
    seconds(6); // the copy in memory has run out, so the next cached read goes to the sheet
    const held = holdNextRead();
    const slow = loadSnapshot(); // collects "Old name"; its answer is held back
    await held.reached;

    await patchCustomer("c1", { name: "New name" });
    const reads = sheet.reads;
    held.release();
    expect((await slow).customers[0].name).toBe("Old name");

    const now = await loadSnapshot();
    expect(now.customers[0].name).toBe("New name");
    expect(sheet.reads).toBe(reads);
    await expectCacheIsTheSheet();
  });

  it("with nothing in memory a write leaves nothing in memory, and a read already on its way is not reused", async () => {
    const read = await loadSnapshot({ fresh: true });
    invalidate();
    const held = holdNextRead();
    const slow = loadSnapshot(); // sees the sheet before the write
    await held.reached;

    await insertCustomer(person("c1", "a@example.com"), read);
    const reads = sheet.reads;
    const next = loadSnapshot(); // must go to the sheet, not wait for `slow`
    held.release();
    expect((await slow).customers).toEqual([]);
    expect((await next).customers.map((c) => c.id)).toEqual(["c1"]);
    expect(sheet.reads).toBe(reads + 1);
  });

  it("a read that lands while an append is being answered does not make the new row show twice", async () => {
    /** Someone else's request reads the sheet when the new row is in it but its answer is not back yet. */
    const readDuringNextAppend = () => {
      sheet.after = async (call) => {
        if (call.op !== "append") return;
        sheet.after = null;
        await loadSnapshot({ fresh: true });
      };
    };
    const read = await loadSnapshot({ fresh: true });

    readDuringNextAppend();
    await insertClaim(booking("b1", "c1"), read);
    let reads = sheet.reads;
    expect((await loadSnapshot()).claims.map((c) => c.claim_id)).toEqual(["b1"]);
    expect(sheet.reads).toBe(reads);

    readDuringNextAppend();
    await insertCustomer(person("w1", "", { source: "walk-in" }), read);
    reads = sheet.reads;
    expect((await loadSnapshot()).customers.map((c) => c.id)).toEqual(["w1"]);
    expect(sheet.reads).toBe(reads);
    await expectCacheIsTheSheet();
  });

  it("two bookings answered out of order are kept in the order of their rows", async () => {
    const read = await loadSnapshot({ fresh: true });
    const held = holdNext("append");
    const first = insertClaim(booking("b1", "c1"), read); // lands on row 2; its answer is held back
    await held.reached;
    await insertClaim(booking("b2", "c2"), read); // lands on row 3 and is answered first
    held.release();
    await first;

    const reads = sheet.reads;
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(cached.claims.map((c) => [c.claim_id, c.row])).toEqual([
      ["b1", 2],
      ["b2", 3],
    ]);
    await expectCacheIsTheSheet();
  });

  it("two registrations for one account answered out of order: the first row saved is the one kept", async () => {
    const read = await loadSnapshot({ fresh: true });
    const held = holdNext("append");
    const first = insertCustomer(person("c1", "a@example.com", { name: "First" }), read);
    await held.reached;
    await insertCustomer(person("c2", "a@example.com", { name: "Second" }), read);
    held.release();
    await first;

    const reads = sheet.reads;
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(cached.customers.map((c) => [c.name, c.row])).toEqual([["First", 2]]);
    await expectCacheIsTheSheet();
  });

  it("a read that lands while a slip is being saved does not make the slip count twice", async () => {
    await loadSnapshot({ fresh: true });
    sheet.after = async (call) => {
      if (call.op !== "append") return;
      sheet.after = null;
      await loadSnapshot({ fresh: true });
    };
    await insertSlip(slip("s1", "c1"));
    expect((await loadSnapshot()).slipCounts.get("c1")).toBe(1);
  });

  it("two requests changing different details of one record both show", async () => {
    await insertCustomer(person("c1", "a@example.com"));
    const earlier = await loadSnapshot({ fresh: true });
    const held = holdNextRead();
    const second = loadSnapshot({ fresh: true }); // the second request reads before the first one writes
    await held.reached;
    await patchCustomer("c1", { arrived_at: "2027-01-10T10:00:00+07:00" }, earlier);
    held.release();

    await patchCustomer("c1", { o_note: "paid in cash" }, await second);
    const reads = sheet.reads;
    const cached = await loadSnapshot();
    expect(sheet.reads).toBe(reads);
    expect(cached.customers[0]).toMatchObject({ arrived_at: "2027-01-10T10:00:00+07:00", o_note: "paid in cash" });
    await expectCacheIsTheSheet();
  });

  it("a change to a record the snapshot in memory has never seen drops it, so the record is not missing", async () => {
    await insertCustomer(person("c1", "a@example.com"));
    const earlier = await loadSnapshot({ fresh: true });
    sheet.addRow(TABS.customers, cellsOf(CUSTOMER_COLS, person("c9", "z@example.com"))); // saved by another server
    const held = holdNextRead();
    const second = loadSnapshot({ fresh: true }); // sees c9, but a write lands before it is back
    await held.reached;
    await patchCustomer("c1", { o_note: "first" }, earlier);
    held.release();

    await patchCustomer("c9", { o_note: "second" }, await second);
    const next = await loadSnapshot();
    expect(next.customers.map((c) => [c.id, c.o_note])).toEqual([
      ["c1", "first"],
      ["c9", "second"],
    ]);
  });
});

// ── step 2: slip counts ─────────────────────────────────────────────────────

describe("slip counts come with the snapshot", () => {
  it("counts each customer's slips in the one read that fetches everything else", async () => {
    await insertSlip(slip("s1", "c1"));
    await insertSlip(slip("s2", "c2"));
    await insertSlip(slip("s3", "c1"));
    const reads = sheet.reads;
    const snap = await loadSnapshot({ fresh: true });
    expect(sheet.reads).toBe(reads + 1);
    expect(Object.fromEntries(snap.slipCounts)).toEqual({ c1: 2, c2: 1 });
    expect(snap.slipCounts.get("nobody")).toBeUndefined();
  });

  it("refuses the 11th slip after 1 read and no write", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    for (let i = 0; i < MAX_SLIPS_PER_CUSTOMER; i++) await submitSlip(mya.id, jpeg(2_000));
    const writes = sheet.writes;
    let error: unknown;
    const reads = await readsDuring(async () => {
      error = await caught(submitSlip(mya.id, jpeg(2_000)));
    });
    expect((error as ServiceError).code).toBe("too_many");
    expect(sheet.writes).toBe(writes);
    expect(reads).toBe(1);
  });

  it("counts slips this server has not seen: the limit is decided from the sheet, not from memory", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    expect((await loadSnapshot()).slipCounts.get(mya.id)).toBeUndefined(); // memory says none
    for (let i = 0; i < MAX_SLIPS_PER_CUSTOMER; i++) {
      sheet.addRow(TABS.slips, [`s${i}`, mya.id, "b1", "2027-01-10T10:00:00+07:00", "3", "1", "AAAA"]); // saved by another server
    }
    const error = await caught(submitSlip(mya.id, jpeg(2_000)));
    expect((error as ServiceError).code).toBe("too_many");
  });
});

// ── step 5: a paid booking is not demoted ───────────────────────────────────

describe("a replacement slip and an approval at the same moment", () => {
  it("leaves the booking confirmed when staff approve it while the new slip is uploading", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    const first = await submitSlip(mya.id, jpeg());
    expect(first.status).toBe("submitted");

    // Between submitSlip's first read and its second: the new slip is in the sheet, and staff approve.
    sheet.after = async (call) => {
      if (call.op !== "append" || call.tab !== TABS.slips) return;
      sheet.after = null;
      await approveClaim(first.claim_id, STAFF);
    };
    const error = await caught(submitSlip(mya.id, jpeg()));

    expect(error).toBeInstanceOf(ServiceError);
    expect((error as ServiceError).code).toBe("locked");
    expect((error as ServiceError).message).toBe("Your booking is already confirmed.");
    const saved = (await loadSnapshot({ fresh: true })).claims.find((c) => c.claim_id === first.claim_id)!;
    expect(saved.status).toBe("confirmed");
    expect(saved.decided_by).toBe(STAFF);
    expect(saved.slip_id).toBe(first.slip_id); // still the slip that staff looked at
    await expectCacheIsTheSheet();
  });

  it("leaves it confirmed also when the approval was saved by another server, unknown to this one's memory", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    const first = await submitSlip(mya.id, jpeg());
    const row = sheet.findRow(TABS.bookings, "claim_id", first.claim_id);

    sheet.after = (call) => {
      if (call.op !== "append" || call.tab !== TABS.slips) return;
      sheet.after = null;
      setCell(TABS.bookings, row, "status", "confirmed");
    };
    const error = await caught(submitSlip(mya.id, jpeg()));

    expect((error as ServiceError).code).toBe("locked");
    expect(sheet.cell(TABS.bookings, row, "status")).toBe("confirmed");
    expect(sheet.cell(TABS.bookings, row, "slip_id")).toBe(first.slip_id);
  });

  it("still takes a replacement slip while the first one is waiting", async () => {
    const mya = await signUp("Mya");
    await bookSlot(mya.id, DAY, "08:30", mya.email);
    const first = await submitSlip(mya.id, jpeg());
    const second = await submitSlip(mya.id, jpeg());
    expect(second.status).toBe("submitted");
    expect(second.slip_id).not.toBe(first.slip_id);
  });
});

// ── the rule the cache must never bend ──────────────────────────────────────

describe("who holds a slot is decided from the sheet, not from memory", () => {
  it("loses to a booking another server saved a moment earlier, though this server's memory never saw it", async () => {
    const mya = await signUp("Mya");
    // Between bookSlot's first read and its own row: a rival's row lands higher in the sheet.
    sheet.after = (call) => {
      if (call.op !== "read") return;
      sheet.after = null;
      sheet.addRow(TABS.bookings, cellsOf(CLAIM_COLS, booking("b-rival", "c-rival")));
    };
    expect(await bookSlot(mya.id, DAY, "08:30", mya.email)).toEqual({ ok: false, reason: "taken" });

    const statuses = (await loadSnapshot({ fresh: true })).claims.map((c) => [c.customer_id, c.row, c.status]);
    expect(statuses).toEqual([
      ["c-rival", 2, "held"],
      [mya.id, 3, "lost"],
    ]);
    await expectCacheIsTheSheet();
  });
});

// ── step 6: how old a snapshot may be when it is used to find a row ─────────

describe("finding the row for a write", () => {
  async function three() {
    await insertCustomer(person("c1", "a@example.com"));
    await insertCustomer(person("c2", "b@example.com"));
    await insertCustomer(person("c3", "c@example.com"));
    return loadSnapshot({ fresh: true });
  }
  const whatsapp = (id: string) => sheet.cell(TABS.customers, sheet.findRow(TABS.customers, "id", id), "whatsapp");

  it("uses a snapshot read 1.4 seconds ago without reading again", async () => {
    const read = await three();
    seconds(1.4);
    const reads = sheet.reads;
    await patchCustomer("c1", { whatsapp: "0811111111" }, read);
    expect(sheet.reads).toBe(reads);
    expect(whatsapp("c1")).toBe("0811111111");
  });

  it("reads again when the snapshot is 1.6 seconds old, and so writes to the right row after a sort", async () => {
    const read = await three();
    seconds(1.6);
    sheet.reverseRows(TABS.customers); // someone sorted the sheet meanwhile
    const reads = sheet.reads;
    await patchCustomer("c1", { whatsapp: "0811111111" }, read);
    expect(sheet.reads).toBe(reads + 1);
    expect(whatsapp("c1")).toBe("0811111111");
    expect(whatsapp("c3")).toBe("+66812345678");
  });
});
