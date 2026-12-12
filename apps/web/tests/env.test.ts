import { afterEach, describe, expect, it, vi } from "vitest";
import { devLoginEnabled } from "@/lib/env";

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
