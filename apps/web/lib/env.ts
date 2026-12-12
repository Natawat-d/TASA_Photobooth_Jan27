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
 * It needs both a development build and an explicit flag, so it can never be on in production.
 */
export const devLoginEnabled = (): boolean =>
  process.env.NODE_ENV === "development" && process.env.DEV_LOGIN === "1";

export const googleSignInConfigured = (): boolean =>
  Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
