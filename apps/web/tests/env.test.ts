import { afterEach, describe, expect, it, vi } from "vitest";
import { devLoginEnabled, publicOrigin } from "@/lib/env";

/** Sets the three things the test-only sign-in looks at. `undefined` means "not set". */
function env(nodeEnv: string, devLogin: string | undefined, vercel: string | undefined) {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.stubEnv("DEV_LOGIN", devLogin);
  vi.stubEnv("VERCEL", vercel);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("devLoginEnabled (sign in by typing any email)", () => {
  it("is on in a development build with the flag set", () => {
    env("development", "1", undefined);
    expect(devLoginEnabled()).toBe(true);
  });

  it("is off in a development build without the flag", () => {
    env("development", undefined, undefined);
    expect(devLoginEnabled()).toBe(false);
    env("development", "0", undefined);
    expect(devLoginEnabled()).toBe(false);
  });

  it("is off in production even with the flag", () => {
    env("production", "1", undefined);
    expect(devLoginEnabled()).toBe(false);
  });

  it("is off in a test run even with the flag", () => {
    env("test", "1", undefined);
    expect(devLoginEnabled()).toBe(false);
  });

  it("is off on Vercel even in a development build with the flag", () => {
    env("development", "1", "1");
    expect(devLoginEnabled()).toBe(false);
  });

  it("is off on Vercel in production with the flag", () => {
    env("production", "1", "1");
    expect(devLoginEnabled()).toBe(false);
  });
});

describe("publicOrigin (the site's address for a scheduled run)", () => {
  it("uses PUBLIC_BASE_URL, without a slash at the end", () => {
    vi.stubEnv("PUBLIC_BASE_URL", " https://booth.example/ ");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "other.vercel.app");
    expect(publicOrigin()).toBe("https://booth.example");
  });
  it("falls back to the production address Vercel gives the project", () => {
    vi.stubEnv("PUBLIC_BASE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "booth.vercel.app");
    expect(publicOrigin()).toBe("https://booth.vercel.app");
  });
  it("refuses to guess when neither is set, so no email carries a dead link", () => {
    vi.stubEnv("PUBLIC_BASE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(() => publicOrigin()).toThrow("PUBLIC_BASE_URL is not set");
  });
});
