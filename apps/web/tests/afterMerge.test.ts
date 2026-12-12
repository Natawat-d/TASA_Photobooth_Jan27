// Behaviour that only exists once the three review fixes sit together.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { liveClaimOf } from "@/lib/booking";
import { TABS } from "@/lib/schema";
import { addWalkIn, bookSlot, recordEmailOutcome, register, rejectClaim, staffReserve, submitSlip } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
let sheet: FakeSheets;

const details = (name: string) => ({
  name,
  student_id: "125841",
  program: "Master's degree",
  photo_email: `${name.toLowerCase()}@personal.example`,
  whatsapp: "+66812345678",
  minimal_frames: 0,
  luxury_frames: 0,
  extra_prints: 0,
  notes: "",
});

function jpeg(): string {
  const b = randomBytes(5_000);
  b[0] = 0xff;
  b[1] = 0xd8;
  b[2] = 0xff;
  return `data:image/jpeg;base64,${b.toString("base64")}`;
}

async function claimOf(customerId: string) {
  const snap = await loadSnapshot({ fresh: true });
  return liveClaimOf(snap.claims, customerId, Date.now())!;
}

/** A customer whose slip was rejected, and whose rejection email could not be sent. */
async function rejectedWithFailedEmail() {
  const mya = await register("mya@example.com", details("Mya"));
  await bookSlot(mya.id, DAY, "08:30", mya.email);
  const submitted = await submitSlip(mya.id, jpeg());
  await rejectClaim(submitted.claim_id, "The slip cannot be read.", STAFF);
  await recordEmailOutcome(submitted.claim_id, "failed");
  expect((await claimOf(mya.id)).email_status).toBe("failed");
  return mya;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  sheet = new FakeSheets();
  for (const time of ["08:30", "08:45"]) sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  setSheetsApi(sheet);
});

afterEach(() => vi.useRealTimers());

describe("an old email outcome does not follow a booking into its next state", () => {
  it("is cleared when the student uploads a new slip", async () => {
    const mya = await rejectedWithFailedEmail();
    await submitSlip(mya.id, jpeg());
    const claim = await claimOf(mya.id);
    expect(claim.status).toBe("submitted");
    expect([claim.email_status, claim.email_at]).toEqual(["", ""]);
  });

  it("is cleared when staff mark the same slot as paid", async () => {
    const mya = await rejectedWithFailedEmail();
    await staffReserve(mya.id, DAY, "08:30", STAFF, true);
    const claim = await claimOf(mya.id);
    expect(claim.status).toBe("confirmed");
    expect([claim.email_status, claim.email_at]).toEqual(["", ""]);
  });

  it("starts empty on the new booking when the slot is changed", async () => {
    const mya = await rejectedWithFailedEmail();
    await bookSlot(mya.id, DAY, "08:45", mya.email);
    const claim = await claimOf(mya.id);
    expect(claim.time).toBe("08:45");
    expect([claim.email_status, claim.email_at]).toEqual(["", ""]);
  });
});

describe("sheet reads", () => {
  it("adding a walk-in costs one read, and the reply after it none", async () => {
    await loadSnapshot({ fresh: true });
    const before = sheet.reads;
    const walkIn = await addWalkIn({ ...details("Somchai"), email: "" }, STAFF);
    const after = await loadSnapshot();
    expect(after.customers.some((c) => c.id === walkIn.id)).toBe(true);
    expect(sheet.reads - before).toBe(1);
  });
});
