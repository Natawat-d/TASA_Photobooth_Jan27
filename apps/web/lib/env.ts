export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Prefix for every tab name, e.g. "test_", so rehearsals never touch the real tabs. */
export const tabPrefix = (): string => process.env.SHEETS_TAB_PREFIX ?? "";

/** When on, emails are logged instead of sent. */
export const emailDryRun = (): boolean => process.env.EMAIL_DRY_RUN === "1";

/**
 * Sign-in by typing any email, for testing on a developer's machine.
 * It is on only when all three hold: a development build (`npm run dev`), DEV_LOGIN=1, and
 * not running on Vercel (which sets VERCEL). A normal deployment is a production build, so
 * the first check already keeps it off there; the Vercel check is a second lock in case a
 * development build is ever deployed. While it is on, anyone who can reach the server can
 * sign in as any email, so use it only on your own computer.
 */
export const devLoginEnabled = (): boolean =>
  process.env.NODE_ENV === "development" && process.env.DEV_LOGIN === "1" && !process.env.VERCEL;

export const googleSignInConfigured = (): boolean =>
  Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

/**
 * The site's public address when no request is being answered (a scheduled run): the one in
 * PUBLIC_BASE_URL, else the production address Vercel gives the project. Links in emails are
 * built from it, so with neither set this throws instead of sending a link that goes nowhere.
 */
export function publicOrigin(): string {
  const fixed = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (fixed) return fixed;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  throw new Error("PUBLIC_BASE_URL is not set");
}
