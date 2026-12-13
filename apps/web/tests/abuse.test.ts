import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http";
import { TABS } from "@/lib/schema";
import { ServiceError, bookSlot, register } from "@/lib/service";
import { apiWriter, WRITES_PER_MINUTE } from "@/lib/session";
import { createAttemptLimiter } from "@/lib/staffLogin";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { FakeSheets } from "./fakeSheets";

// Google allows about 60 sheet reads a minute for the whole site. One signed-in account
// sending requests in a loop must not be able to spend them all.

const signedIn = vi.hoisted(() => ({ email: "" }));
vi.mock("@/auth", () => ({ auth: async () => (signedIn.email ? { user: { email: signedIn.email, name: "" } } : null) }));

const T0 = new Date("2027-01-10T10:00:00+07:00");
const DAY = "2027-01-20";
const details = {
  name: "Mya",
  student_id: "125841",
  program: "Master's degree",
  photo_email: "mya@personal.example",
  whatsapp: "+66812345678",
  minimal_frames: 0,
  luxury_frames: 0,
  extra_prints: 0,
  notes: "",
};
const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof HttpError || e instanceof ServiceError) return { status: e.status, code: e.code };
    throw e;
  }
  return null;
};

let sheet: FakeSheets;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  sheet = new FakeSheets();
  sheet.addRow(TABS.slots, [DAY, "08:30", "yes"]);
  sheet.addRow(TABS.slots, [DAY, "09:15", "no"]);
  sheet.addRow(TABS.slots, ["2027-01-05", "08:30", "yes"]); // already in the past
  setSheetsApi(sheet);
  signedIn.email = "";
});
afterEach(() => vi.useRealTimers());

describe("requests that are going to be refused anyway", () => {
  it("registering while registration is closed costs no read of the sheet", async () => {
    sheet.addRow(TABS.settings, ["registration_open", "no", ""]);
    await loadSnapshot(); // any page view a moment ago
    const before = sheet.reads;
    for (let i = 0; i < 30; i++) {
      expect(await refusal(register("stranger@example.com", details))).toEqual({ status: 403, code: "closed" });
    }
    expect(sheet.reads).toBe(before);
  });

  it("someone already registered can still change their details while registration is closed", async () => {
    await register("mya@example.com", details);
    sheet.addRow(TABS.settings, ["registration_open", "no", ""]);
    vi.setSystemTime(new Date(T0.getTime() + 60_000));
    const updated = await register("mya@example.com", { ...details, whatsapp: "+66000000000" });
    expect(updated.whatsapp).toBe("+66000000000");
  });

  it.each([
    ["a time that is not in the sheet", DAY, "23:45"],
    ["a slot that is closed", DAY, "09:15"],
    ["a slot in the past", "2027-01-05", "08:30"],
  ])("booking %s costs no read of the sheet", async (_label, date, time) => {
    const mya = await register("mya@example.com", details);
    await loadSnapshot();
    const before = sheet.reads;
    for (let i = 0; i < 30; i++) {
      expect(await bookSlot(mya.id, date, time, "mya@example.com")).toEqual({ ok: false, reason: "closed" });
    }
    expect(sheet.reads).toBe(before);
  });

  it("booking anything while registration is closed costs no read of the sheet", async () => {
    const mya = await register("mya@example.com", details);
    sheet.addRow(TABS.settings, ["registration_open", "no", ""]);
    await loadSnapshot({ fresh: true });
    const before = sheet.reads;
    expect(await bookSlot(mya.id, DAY, "08:30", "mya@example.com")).toEqual({ ok: false, reason: "closed" });
    expect(sheet.reads).toBe(before);
  });

  it("a real booking still reads the sheet freshly before it decides", async () => {
    const mya = await register("mya@example.com", details);
    await loadSnapshot();
    const before = sheet.reads;
    expect((await bookSlot(mya.id, DAY, "08:30", "mya@example.com")).ok).toBe(true);
    expect(sheet.reads).toBeGreaterThan(before);
  });
});

describe("one account changing its booking again and again", () => {
  it("is let through a person's number of times a minute, then asked to wait", async () => {
    signedIn.email = "loop@example.com";
    for (let i = 0; i < WRITES_PER_MINUTE; i++) expect((await apiWriter()).email).toBe("loop@example.com");
    expect(await refusal(apiWriter())).toEqual({ status: 429, code: "slow_down" });
  });

  it("does not slow anyone else down", async () => {
    signedIn.email = "loop2@example.com";
    for (let i = 0; i < WRITES_PER_MINUTE + 5; i++) await refusal(apiWriter());
    signedIn.email = "mya@example.com";
    expect((await apiWriter()).email).toBe("mya@example.com");
  });

  it("can go on after a minute", async () => {
    signedIn.email = "loop3@example.com";
    for (let i = 0; i < WRITES_PER_MINUTE; i++) await apiWriter();
    expect(await refusal(apiWriter())).toEqual({ status: 429, code: "slow_down" });
    vi.setSystemTime(new Date(T0.getTime() + 61_000));
    expect((await apiWriter()).email).toBe("loop3@example.com");
  });

  it("still refuses someone who is not signed in with 401", async () => {
    expect(await refusal(apiWriter())).toEqual({ status: 401, code: "signed_out" });
  });
});

describe("the memory of wrong tries", () => {
  it("does not grow without end when tries come from very many addresses", () => {
    const limiter = createAttemptLimiter({ max: 8, windowMs: 600_000 }, () => 1_000);
    for (let i = 0; i < 25_000; i++) limiter.fail(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`);
    expect(limiter.size()).toBeLessThanOrEqual(10_000);
  });

  it("is one count for the whole server, however many copies of the code are loaded", async () => {
    vi.resetModules();
    const a = await import("@/lib/staffLogin");
    vi.resetModules();
    const b = await import("@/lib/staffLogin");
    expect(a).not.toBe(b);
    for (let i = 0; i < a.LOGIN_MAX_TRIES; i++) a.loginLimiter.fail("203.0.113.7");
    expect(b.loginLimiter.blocked("203.0.113.7")).toBe(true);
    b.loginLimiter.reset("203.0.113.7");
  });
});
