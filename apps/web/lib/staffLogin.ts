// A second way into the staff console: one shared username and password, set as
// STAFF_USER and STAFF_PASSWORD where the site is hosted. It exists beside the Google
// accounts in the sheet's Staff tab, for a booth phone or a helper without a listed account.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** The sign-in provider's id, as next-auth knows it. */
export const STAFF_PROVIDER = "staff-password";

/** A shorter password switches the sign-in off instead of leaving a weak door open. */
export const MIN_STAFF_PASSWORD = 12;

export type StaffLoginConfig = { user: string; password: string; secret: string };

type Env = Record<string, string | undefined>;

/** The username and password staff share, or null when this sign-in is switched off. */
export function staffLoginConfig(env: Env = process.env): StaffLoginConfig | null {
  const user = env.STAFF_USER?.trim() ?? "";
  const password = env.STAFF_PASSWORD ?? "";
  if (!user || password.length < MIN_STAFF_PASSWORD) return null;
  return { user, password, secret: env.AUTH_SECRET ?? "" };
}

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();
/** Compares without stopping at the first difference, so timing says nothing about the text. */
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export function checkStaffLogin(config: StaffLoginConfig | null, username: unknown, password: unknown): boolean {
  if (!config || typeof username !== "string" || typeof password !== "string") return false;
  // Both are always compared, so a wrong username takes as long as a wrong password.
  const userOk = same(username.trim().toLowerCase(), config.user.toLowerCase());
  const passwordOk = same(password, config.password);
  return userOk && passwordOk;
}

/**
 * Kept inside a staff session when it is made. A session is honoured only while this still
 * matches the current settings, so changing the password signs every staff session out.
 */
export function staffLoginFingerprint(config: StaffLoginConfig): string {
  return createHmac("sha256", config.secret).update(`${config.user.toLowerCase()}\n${config.password}`, "utf8").digest("hex");
}

export type Viewer = {
  /** A Google account's email; for the staff login, a label that cannot be an email. */
  email: string;
  name: string;
  /** True when signed in with the shared staff username and password. */
  staffLogin: boolean;
};

export type SessionLike = { user?: { email?: string | null; name?: string | null } | null; staffKey?: string | null } | null | undefined;

/** How the staff login is written wherever the site records who did something. */
export const staffLoginLabel = (user: string) => `${user} (staff login)`;

/** Who a session belongs to, or null when it belongs to nobody (any more). */
export function viewerOf(session: SessionLike, config: StaffLoginConfig | null): Viewer | null {
  if (!session) return null;
  if (session.staffKey) {
    if (!config || !same(session.staffKey, staffLoginFingerprint(config))) return null;
    return { email: staffLoginLabel(config.user), name: config.user, staffLogin: true };
  }
  const email = session.user?.email?.trim().toLowerCase();
  if (!email) return null;
  return { email, name: session.user?.name ?? "", staffLogin: false };
}

/** Which address a sign-in try came from: the first one in the x-forwarded-for header. */
export function clientKey(forwardedFor: string | null | undefined): string {
  return forwardedFor?.split(",")[0]?.trim() || "unknown";
}

/** The most keys a limiter remembers. Past this it forgets everything rather than grow. */
const LIMITER_MAX_KEYS = 10_000;

/**
 * Counts events per key (wrong tries per address, writes per account) and says when a key
 * has had too many in the window. It lives in one server's memory, and each server counts
 * for itself: enough to slow a loop or a guesser down, not a guarantee. What protects the
 * staff sign-in is the password itself, which is why it must be long and random.
 */
export function createAttemptLimiter({ max, windowMs }: { max: number; windowMs: number }, now: () => number = () => Date.now()) {
  const seen = new Map<string, number[]>();
  const recent = (key: string) => (seen.get(key) ?? []).filter((t) => now() - t < windowMs);
  let prunedAt = -Infinity;
  const count = (key: string) => {
    if (seen.size > 500 && now() - prunedAt >= windowMs / 10) {
      for (const k of seen.keys()) if (recent(k).length === 0) seen.delete(k);
      prunedAt = now();
    }
    if (seen.size >= LIMITER_MAX_KEYS) seen.clear();
    seen.set(key, [...recent(key), now()]);
  };
  return {
    blocked: (key: string) => recent(key).length >= max,
    /** Records one event for the key. */
    count,
    /** The same, under the name the sign-in code uses: one wrong try. */
    fail: count,
    reset: (key: string) => void seen.delete(key),
    size: () => seen.size,
  };
}
export type AttemptLimiter = ReturnType<typeof createAttemptLimiter>;

const LIMITERS_KEY = Symbol.for("tasa.photobooth.limiters");

/**
 * The limiter with this name, one for the whole server. Next.js loads this file more than
 * once in one server (for pages and for API routes), and each copy must see the same count.
 */
export function serverLimiter(name: string, opts: { max: number; windowMs: number }): AttemptLimiter {
  const shared = globalThis as { [LIMITERS_KEY]?: Map<string, AttemptLimiter> };
  const all = (shared[LIMITERS_KEY] ??= new Map());
  let limiter = all.get(name);
  if (!limiter) all.set(name, (limiter = createAttemptLimiter(opts)));
  return limiter;
}

export const LOGIN_MAX_TRIES = 8;
export const LOGIN_WINDOW_MS = 10 * 60_000;

/** The one limiter the running server uses for the staff sign-in. */
export const loginLimiter = serverLimiter("staff-login", { max: LOGIN_MAX_TRIES, windowMs: LOGIN_WINDOW_MS });
