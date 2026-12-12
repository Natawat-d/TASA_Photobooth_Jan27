import { describe, expect, it } from "vitest";
import {
  MIN_STAFF_PASSWORD,
  checkStaffLogin,
  clientKey,
  createAttemptLimiter,
  staffLoginConfig,
  staffLoginFingerprint,
  viewerOf,
} from "@/lib/staffLogin";

const GOOD = "correct-horse-battery";
const env = (user?: string, password?: string, secret = "a-signing-secret") => ({ STAFF_USER: user, STAFF_PASSWORD: password, AUTH_SECRET: secret });
const config = () => staffLoginConfig(env("tasa", GOOD))!;

describe("staffLoginConfig (is the username-and-password sign-in switched on?)", () => {
  it("is off when the username or the password is not set", () => {
    expect(staffLoginConfig(env(undefined, GOOD))).toBeNull();
    expect(staffLoginConfig(env("tasa", undefined))).toBeNull();
    expect(staffLoginConfig(env("  ", GOOD))).toBeNull();
    expect(staffLoginConfig(env("tasa", ""))).toBeNull();
  });

  it(`is off when the password is shorter than ${MIN_STAFF_PASSWORD} characters, so a weak one cannot be used by mistake`, () => {
    expect(MIN_STAFF_PASSWORD).toBe(12);
    expect(staffLoginConfig(env("tasa", "elevenchars"))).toBeNull();
    expect(staffLoginConfig(env("tasa", "twelve-chars"))).not.toBeNull();
  });

  it("is on with both set: the username trimmed, the password exactly as typed", () => {
    expect(staffLoginConfig(env(" tasa ", ` ${GOOD} `))).toMatchObject({ user: "tasa", password: ` ${GOOD} ` });
  });
});

describe("checkStaffLogin", () => {
  it("accepts the right username and password", () => {
    expect(checkStaffLogin(config(), "tasa", GOOD)).toBe(true);
  });

  it("does not mind capitals or spaces around the username (phones add them)", () => {
    expect(checkStaffLogin(config(), "  Tasa ", GOOD)).toBe(true);
  });

  it.each([["wrong capitals", GOOD.toUpperCase()], ["a space added", `${GOOD} `], ["only the start", GOOD.slice(0, 12)], ["nothing", ""], ["something longer", `${GOOD}x`]])(
    "refuses a password with %s",
    (_label, attempt) => {
      expect(checkStaffLogin(config(), "tasa", attempt)).toBe(false);
    },
  );

  it("refuses the right password with another username", () => {
    expect(checkStaffLogin(config(), "admin", GOOD)).toBe(false);
    expect(checkStaffLogin(config(), "", GOOD)).toBe(false);
  });

  it("refuses everything while the sign-in is switched off, even blanks", () => {
    expect(checkStaffLogin(null, "", "")).toBe(false);
    expect(checkStaffLogin(null, "tasa", GOOD)).toBe(false);
  });

  it("refuses values that are not text", () => {
    expect(checkStaffLogin(config(), undefined, undefined)).toBe(false);
    expect(checkStaffLogin(config(), "tasa", ["x"] as unknown)).toBe(false);
    expect(checkStaffLogin(config(), { toString: () => "tasa" } as unknown, GOOD)).toBe(false);
  });
});

describe("staffLoginFingerprint (what a staff session remembers about the password it was made with)", () => {
  it("is the same for the same username, password and signing secret", () => {
    expect(staffLoginFingerprint(config())).toBe(staffLoginFingerprint(config()));
  });

  it("changes when the password, the username or the signing secret changes", () => {
    const base = staffLoginFingerprint(config());
    expect(staffLoginFingerprint(staffLoginConfig(env("tasa", `${GOOD}!`))!)).not.toBe(base);
    expect(staffLoginFingerprint(staffLoginConfig(env("tasa2", GOOD))!)).not.toBe(base);
    expect(staffLoginFingerprint(staffLoginConfig(env("tasa", GOOD, "another-secret"))!)).not.toBe(base);
  });

  it("does not contain the password", () => {
    expect(staffLoginFingerprint(config())).not.toContain(GOOD);
    expect(staffLoginFingerprint(config())).toMatch(/^[0-9a-f]{32,}$/);
  });
});

describe("viewerOf (who a session is)", () => {
  const key = () => staffLoginFingerprint(config());

  it("is nobody without a session", () => {
    expect(viewerOf(null, config())).toBeNull();
    expect(viewerOf({ user: {} }, config())).toBeNull();
  });

  it("is the Google account's email, in small letters, for a Google session", () => {
    expect(viewerOf({ user: { email: " Mali@Example.com ", name: "Mali" } }, config())).toEqual({ email: "mali@example.com", name: "Mali", staffLogin: false });
  });

  it("is the staff login for a session made with the current username and password", () => {
    expect(viewerOf({ user: { name: "tasa" }, staffKey: key() }, config())).toEqual({ email: "tasa (staff login)", name: "tasa", staffLogin: true });
  });

  it("is nobody once the password has been changed: old staff sessions stop working", () => {
    expect(viewerOf({ user: { name: "tasa" }, staffKey: key() }, staffLoginConfig(env("tasa", "a-brand-new-password")))).toBeNull();
  });

  it("is nobody once the username-and-password sign-in has been switched off", () => {
    expect(viewerOf({ user: { name: "tasa" }, staffKey: key() }, null)).toBeNull();
  });

  it("never falls back to an email inside a staff session whose key is out of date", () => {
    expect(viewerOf({ user: { email: "lead@example.com", name: "x" }, staffKey: "stale" }, config())).toBeNull();
  });

  it("does not let a Google session claim to be the staff login by its email or name", () => {
    const v = viewerOf({ user: { email: "tasa (staff login)", name: "tasa" } }, config());
    expect(v?.staffLogin).toBe(false);
  });
});

describe("the limit on wrong tries", () => {
  const make = () => {
    const clock = { now: 1_000_000 };
    return { clock, limiter: createAttemptLimiter({ max: 3, windowMs: 60_000 }, () => clock.now) };
  };

  it("blocks an address after the allowed number of wrong tries, and only that address", () => {
    const { limiter } = make();
    for (let i = 0; i < 3; i++) {
      expect(limiter.blocked("1.1.1.1")).toBe(false);
      limiter.fail("1.1.1.1");
    }
    expect(limiter.blocked("1.1.1.1")).toBe(true);
    expect(limiter.blocked("2.2.2.2")).toBe(false);
  });

  it("lets the address try again when the waiting time is over", () => {
    const { limiter, clock } = make();
    for (let i = 0; i < 3; i++) limiter.fail("1.1.1.1");
    clock.now += 59_000;
    expect(limiter.blocked("1.1.1.1")).toBe(true);
    clock.now += 2_000;
    expect(limiter.blocked("1.1.1.1")).toBe(false);
  });

  it("forgets the wrong tries after a correct sign-in", () => {
    const { limiter } = make();
    limiter.fail("1.1.1.1");
    limiter.fail("1.1.1.1");
    limiter.reset("1.1.1.1");
    limiter.fail("1.1.1.1");
    expect(limiter.blocked("1.1.1.1")).toBe(false);
  });

  it("does not grow without end: old addresses are dropped", () => {
    const { limiter, clock } = make();
    for (let i = 0; i < 5_000; i++) limiter.fail(`10.0.${Math.floor(i / 250)}.${i % 250}`);
    clock.now += 61_000;
    limiter.fail("9.9.9.9");
    expect(limiter.size()).toBeLessThan(10);
  });
});

describe("clientKey (which address a sign-in try came from)", () => {
  it("is the first address in the forwarded list", () => {
    expect(clientKey("203.0.113.7, 10.0.0.1")).toBe("203.0.113.7");
    expect(clientKey(" 203.0.113.7 ")).toBe("203.0.113.7");
  });

  it("is one shared bucket when the address is unknown", () => {
    expect(clientKey(null)).toBe("unknown");
    expect(clientKey("")).toBe("unknown");
  });
});
