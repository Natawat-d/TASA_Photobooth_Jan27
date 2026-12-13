import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { route } from "@/lib/http";
import { pageSnapshot } from "@/lib/session";
import { insertCustomer, loadSnapshot, setSheetsApi, writeToken } from "@/lib/store";
import { NOTE_COOKIE, openNote, sealNote } from "@/lib/writeNote";
import { makeCustomer } from "./factories";
import { FakeSheets } from "./fakeSheets";

// After a write, the reply carries a short-lived cookie: a signed note saying a write has
// just happened. The next request hands it back, and a server that did not make the write
// then reads the sheet instead of trusting a copy from before it.

// The browser's cookies as a page sees them, set by each test.
const browser = vi.hoisted(() => ({ cookies: {} as Record<string, string>, outsideRequest: false }));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    if (browser.outsideRequest) throw new Error("`cookies` was called outside a request scope");
    return { get: (name: string) => (name in browser.cookies ? { name, value: browser.cookies[name] } : undefined) };
  },
}));

const SECRET = "a-signing-secret";
const customer = (id: string) => {
  const { row: _row, ...rest } = makeCustomer({ id, email: `${id}@example.com`, pass_code: `pass-${id}` });
  return rest;
};
const cookieOf = (response: Response) => response.headers.get("set-cookie") ?? "";
const request = (cookie?: string) =>
  new Request("https://booth.example/api/x", { headers: cookie ? { cookie } : {} });

let sheet: FakeSheets;
beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", SECRET);
  sheet = new FakeSheets();
  setSheetsApi(sheet);
  browser.cookies = {};
  browser.outsideRequest = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("the signed note", () => {
  it("opens to the same note it was sealed from", () => {
    expect(openNote(sealNote("srv-1.4.1800000000000"))).toBe("srv-1.4.1800000000000");
  });

  it.each([
    ["changed", (sealed: string) => sealed.replace("srv-1.4", "srv-1.5")],
    ["unsigned", () => "srv-1.4.1800000000000"],
    ["signed with another secret", () => sealNote("srv-1.4.1800000000000", "another-secret")],
    ["empty", () => ""],
    ["very long", () => "x".repeat(5_000)],
  ])("is refused when %s", (_label, spoil) => {
    expect(openNote(spoil(sealNote("srv-1.4.1800000000000")))).toBeUndefined();
  });

  it("is not made or accepted when the site has no signing secret", () => {
    const sealed = sealNote("srv-1.4.1800000000000");
    vi.stubEnv("AUTH_SECRET", "");
    expect(sealNote("srv-1.4.1800000000000")).toBe("");
    expect(openNote(sealed)).toBeUndefined();
  });
});

describe("a route's reply", () => {
  it("carries the note after the route wrote to the sheet", async () => {
    const handler = route(async (_request: Request) => {
      await insertCustomer(customer("c1"));
      return Response.json({ ok: true });
    });
    const cookie = cookieOf(await handler(request()));
    expect(cookie).toMatch(new RegExp(`^${NOTE_COOKIE}=`));
    expect(cookie).toMatch(/Max-Age=15/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Secure/);
    expect(openNote(decodeURIComponent(cookie.split(";")[0].slice(NOTE_COOKIE.length + 1)))).toBe(writeToken());
  });

  it("carries the note when the route wrote and then failed", async () => {
    const handler = route(async (_request: Request) => {
      await insertCustomer(customer("c1"));
      throw new Error("the second step failed");
    });
    const silent = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handler(request());
    silent.mockRestore();
    expect(response.status).toBe(500);
    expect(cookieOf(response)).toMatch(new RegExp(`^${NOTE_COOKIE}=`));
  });

  it("carries no note when the route only read", async () => {
    const handler = route(async (_request: Request) => {
      await loadSnapshot();
      return Response.json({ ok: true });
    });
    expect(cookieOf(await handler(request()))).toBe("");
  });

  it("carries no note when only another request wrote at the same moment", async () => {
    let letReaderFinish = () => {};
    const readerMayFinish = new Promise<void>((resolve) => (letReaderFinish = resolve));
    const reader = route(async (_request: Request) => {
      await loadSnapshot();
      await readerMayFinish; // still being answered while the other request writes
      return Response.json({ ok: true });
    });
    const writer = route(async (_request: Request) => {
      await insertCustomer(customer("c1"));
      return Response.json({ ok: true });
    });
    const reading = reader(request());
    const written = await writer(request());
    letReaderFinish();
    expect(cookieOf(written)).toMatch(new RegExp(`^${NOTE_COOKIE}=`));
    expect(cookieOf(await reading)).toBe("");
  });

  it("still arrives when the reply's headers cannot be changed", async () => {
    const handler = route(async (_request: Request) => {
      await insertCustomer(customer("c1"));
      return Response.redirect("https://booth.example/me", 303);
    });
    const response = await handler(request());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://booth.example/me");
    expect(cookieOf(response)).toMatch(new RegExp(`^${NOTE_COOKIE}=`));
  });
});

describe("a request that carries a note from another server", () => {
  const fromAnotherServer = () => `${NOTE_COOKIE}=${encodeURIComponent(sealNote(`other-srv.1.${Date.now()}`))}`;
  const reader = route(async (_request: Request) => {
    await loadSnapshot();
    return Response.json({ ok: true });
  });

  it("makes the route read the sheet instead of using its remembered copy", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await loadSnapshot();
    const before = sheet.reads;
    await reader(request(fromAnotherServer()));
    expect(sheet.reads).toBe(before + 1);
  });

  it("is ignored when the note is not signed by this site", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await loadSnapshot();
    const before = sheet.reads;
    await reader(request(`${NOTE_COOKIE}=${encodeURIComponent(`other-srv.1.${Date.now()}`)}`));
    await reader(request(`${NOTE_COOKIE}=${encodeURIComponent(sealNote(`other-srv.1.${Date.now()}`, "not-our-secret"))}`));
    expect(sheet.reads).toBe(before);
  });

  it("is found among other cookies", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await loadSnapshot();
    const before = sheet.reads;
    await reader(request(`authjs.session-token=abc; ${fromAnotherServer()}; theme=dark`));
    expect(sheet.reads).toBe(before + 1);
  });
});

describe("a page", () => {
  it("reads the sheet when the browser carries a note from another server", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await loadSnapshot();
    browser.cookies[NOTE_COOKIE] = sealNote(`other-srv.1.${Date.now()}`);
    const before = sheet.reads;
    await pageSnapshot();
    expect(sheet.reads).toBe(before + 1);
  });

  it("uses the remembered copy when the browser carries no note, or one that is not ours", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await loadSnapshot();
    const before = sheet.reads;
    await pageSnapshot();
    browser.cookies[NOTE_COOKIE] = `other-srv.1.${Date.now()}.forged`;
    await pageSnapshot();
    expect(sheet.reads).toBe(before);
  });

  it("shows this server's own write without reading the sheet", async () => {
    await loadSnapshot();
    await insertCustomer(customer("c1"));
    browser.cookies[NOTE_COOKIE] = sealNote(writeToken());
    const before = sheet.reads;
    const snap = await pageSnapshot();
    expect(snap.customers.map((c) => c.id)).toEqual(["c1"]);
    expect(sheet.reads).toBe(before);
  });

  it("can still be asked for outside a request", async () => {
    browser.outsideRequest = true;
    expect((await pageSnapshot()).customers).toEqual([]);
  });
});
