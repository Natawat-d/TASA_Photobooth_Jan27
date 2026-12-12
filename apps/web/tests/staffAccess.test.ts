import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http";
import { apiStaff, apiViewer, getViewer, isStaff } from "@/lib/session";
import { staffLoginConfig, staffLoginFingerprint } from "@/lib/staffLogin";

// Who is signed in is decided by the test; the Staff tab holds one Google account.
const current = vi.hoisted(() => ({ session: null as unknown }));
vi.mock("@/auth", () => ({ auth: async () => current.session }));
vi.mock("@/lib/store", async (original) => ({
  ...(await original<typeof import("@/lib/store")>()),
  loadSnapshot: async () => ({ staff: new Set(["lead@example.com"]) }),
}));

const PASSWORD = "correct-horse-battery";
const staffSession = () => ({ user: { name: "tasa" }, staffKey: staffLoginFingerprint(staffLoginConfig()!) });
const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, code: e.code };
    throw e;
  }
  return null;
};

beforeEach(() => {
  vi.stubEnv("STAFF_USER", "tasa");
  vi.stubEnv("STAFF_PASSWORD", PASSWORD);
  vi.stubEnv("AUTH_SECRET", "a-signing-secret");
  current.session = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("staff pages and staff routes", () => {
  it("let in a session made with the staff username and password, with nothing in the Staff tab", async () => {
    current.session = staffSession();
    const viewer = await apiStaff();
    expect(viewer).toMatchObject({ email: "tasa (staff login)", staffLogin: true });
    expect(await isStaff(viewer)).toBe(true);
  });

  it("still let in a Google account that is in the Staff tab", async () => {
    current.session = { user: { email: "Lead@Example.com", name: "Lead" } };
    expect(await apiStaff()).toMatchObject({ email: "lead@example.com", staffLogin: false });
  });

  it("still refuse a Google account that is not in the Staff tab", async () => {
    current.session = { user: { email: "mali@example.com", name: "Mali" } };
    expect(await refusal(apiStaff())).toEqual({ status: 403, code: "not_staff" });
  });

  it("treat a staff session as signed out after the password is changed", async () => {
    current.session = staffSession();
    vi.stubEnv("STAFF_PASSWORD", "a-brand-new-password");
    expect(await getViewer()).toBeNull();
    expect(await refusal(apiStaff())).toEqual({ status: 401, code: "signed_out" });
  });

  it("treat a staff session as signed out after the username-and-password sign-in is switched off", async () => {
    current.session = staffSession();
    vi.stubEnv("STAFF_PASSWORD", "");
    expect(await refusal(apiStaff())).toEqual({ status: 401, code: "signed_out" });
  });

  it("refuse when nobody is signed in", async () => {
    expect(await refusal(apiStaff())).toEqual({ status: 401, code: "signed_out" });
  });
});

describe("student routes (register, book, pay)", () => {
  it("refuse the staff login: it is not a person with a booking", async () => {
    current.session = staffSession();
    expect(await refusal(apiViewer())).toEqual({ status: 403, code: "staff_login" });
  });

  it("serve a Google account as before", async () => {
    current.session = { user: { email: "mali@example.com", name: "Mali" } };
    expect(await apiViewer()).toMatchObject({ email: "mali@example.com", staffLogin: false });
  });
});
