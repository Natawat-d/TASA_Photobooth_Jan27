import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeCustomer } from "./factories";
import { FakeSheets } from "./fakeSheets";

// Next.js loads lib/store.ts twice in one server: once for pages, once for API routes
// (measured on a production build). A booking is written by an API route and the next page
// is drawn by the page copy, so the two copies must share one view of the sheet.

type Store = typeof import("@/lib/store");
const newCopy = async (): Promise<Store> => {
  vi.resetModules();
  return import("@/lib/store");
};
const customer = (id: string, email: string) => {
  const { row: _row, ...rest } = makeCustomer({ id, email, pass_code: `pass-${id}` });
  return rest;
};

let sheet: FakeSheets;
let routes: Store;
let pages: Store;

beforeEach(async () => {
  sheet = new FakeSheets();
  routes = await newCopy();
  routes.setSheetsApi(sheet);
  pages = await newCopy();
});
afterEach(() => vi.useRealTimers());

describe("two copies of the store in one server", () => {
  it("share one remembered copy of the sheet: the second copy reads nothing", async () => {
    await routes.loadSnapshot();
    const before = sheet.reads;
    const snap = await pages.loadSnapshot();
    expect(sheet.reads).toBe(before);
    expect(snap.slots).toBeDefined();
  });

  it("a page sees what an API route has just written, without reading the sheet", async () => {
    await pages.loadSnapshot(); // a student opens a page
    await routes.insertCustomer(customer("c1", "mali@example.com")); // then registers through the API
    const before = sheet.reads;
    const snap = await pages.loadSnapshot(); // and the next page is drawn
    expect(snap.customers.map((c) => c.email)).toEqual(["mali@example.com"]);
    expect(sheet.reads).toBe(before);
  });

  it("a write by one copy stops the other copy's slow read from becoming the remembered copy", async () => {
    await routes.loadSnapshot();
    await routes.insertCustomer(customer("c1", "mali@example.com"));
    const snap = await pages.loadSnapshot({ fresh: true });
    expect(snap.customers).toHaveLength(1);
    expect((await routes.loadSnapshot()).customers).toHaveLength(1);
  });
});

describe("a page drawn by another server than the one that wrote", () => {
  // The browser carries a note of the write (a cookie); the page hands it to loadSnapshot.
  const fromAnotherServer = (at: number) => `other-server.1.${at}`;

  it("the server that wrote trusts its own remembered copy: no read", async () => {
    await routes.loadSnapshot();
    await routes.insertCustomer(customer("c1", "mali@example.com"));
    const token = routes.writeToken();
    const before = sheet.reads;
    const snap = await pages.loadSnapshot({ after: token });
    expect(snap.customers).toHaveLength(1);
    expect(sheet.reads).toBe(before);
  });

  it("another server reads the sheet when its copy is older than the write", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await pages.loadSnapshot(); // remembered copy from before the write
    vi.advanceTimersByTime(2_000);
    const token = fromAnotherServer(Date.now()); // the write happened elsewhere, now
    vi.advanceTimersByTime(300);
    const before = sheet.reads;
    await pages.loadSnapshot({ after: token });
    expect(sheet.reads).toBe(before + 1);
  });

  it("another server does not read again once its copy was read well after the write", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const token = fromAnotherServer(Date.now());
    vi.advanceTimersByTime(2_000);
    await pages.loadSnapshot(); // read 2 s after the write
    const before = sheet.reads;
    await pages.loadSnapshot({ after: token });
    expect(sheet.reads).toBe(before);
  });

  it("a read that began too soon after the write is not trusted (clocks differ between servers)", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const token = fromAnotherServer(Date.now());
    vi.advanceTimersByTime(300);
    await pages.loadSnapshot();
    const before = sheet.reads;
    await pages.loadSnapshot({ after: token });
    expect(sheet.reads).toBe(before + 1);
  });

  it.each([["nonsense", "hello"], ["empty", ""], ["missing parts", "a.b"], ["not a time", "other.1.soon"], ["very long", "x".repeat(500)]])(
    "ignores a note that is %s",
    async (_label, token) => {
      await pages.loadSnapshot();
      const before = sheet.reads;
      await pages.loadSnapshot({ after: token });
      expect(sheet.reads).toBe(before);
    },
  );

  it("ignores a note older than 15 seconds", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const token = fromAnotherServer(Date.now() - 16_000);
    await pages.loadSnapshot();
    vi.advanceTimersByTime(100);
    const before = sheet.reads;
    await pages.loadSnapshot({ after: token });
    expect(sheet.reads).toBe(before);
  });

  it("treats a note from the future as written now: one read, not a way to skip the remembered copy for long", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await pages.loadSnapshot();
    const token = fromAnotherServer(Date.now() + 3_600_000);
    const before = sheet.reads;
    await pages.loadSnapshot({ after: token });
    expect(sheet.reads).toBe(before + 1);
  });

  it("gives a different note after each write, and none before the first", async () => {
    expect(routes.writeToken()).toBe("");
    await routes.insertCustomer(customer("c1", "a@example.com"));
    const first = routes.writeToken();
    await routes.insertCustomer(customer("c2", "b@example.com"));
    expect(first).toMatch(/^[\w-]+\.\d+\.\d+$/);
    expect(routes.writeToken()).not.toBe(first);
  });
});

describe("a note that has already caused a read", () => {
  it("does not cause a second one while that copy is remembered", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await pages.loadSnapshot();
    const token = `other-server.7.${Date.now()}`;
    vi.advanceTimersByTime(200);
    const before = sheet.reads;
    await pages.loadSnapshot({ after: token }); // the page drawn right after the write
    vi.advanceTimersByTime(2_000);
    await pages.loadSnapshot({ after: token }); // the status check 2 s later
    await routes.loadSnapshot({ after: token }); // by either copy of the store
    expect(sheet.reads).toBe(before + 1);
  });

  it("is honoured by every read made while answering the request that carried it", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await routes.loadSnapshot();
    const token = `other-server.3.${Date.now()}`;
    const before = sheet.reads;
    await routes.withWriteNote(token, async () => {
      await routes.loadSnapshot();
      await routes.loadSnapshot();
    });
    expect(sheet.reads).toBe(before + 1);
    await routes.loadSnapshot(); // a request without the note is not affected
    expect(sheet.reads).toBe(before + 1);
  });
});

describe("many requests at once that carry the same note", () => {
  it("share one read of the sheet", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await pages.loadSnapshot();
    const token = `other-server.9.${Date.now()}`;
    const before = sheet.reads;
    const all = await Promise.all(Array.from({ length: 50 }, () => pages.loadSnapshot({ after: token })));
    expect(sheet.reads).toBe(before + 1);
    expect(new Set(all).size).toBe(1);
  });

  it("each different note still gets its own read", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await pages.loadSnapshot();
    const before = sheet.reads;
    await Promise.all([
      pages.loadSnapshot({ after: `server-b.1.${Date.now()}` }),
      pages.loadSnapshot({ after: `server-c.1.${Date.now()}` }),
    ]);
    expect(sheet.reads).toBe(before + 2);
  });
});
