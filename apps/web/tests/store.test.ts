import { beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  insertClaim,
  insertCustomer,
  insertSlip,
  loadSnapshot,
  patchClaim,
  patchCustomer,
  readSlip,
  setSheetsApi,
} from "@/lib/store";
import { TABS } from "@/lib/schema";
import { FakeSheets } from "./fakeSheets";
import { makeClaim, makeCustomer } from "./factories";

let sheet: FakeSheets;

beforeEach(() => {
  sheet = new FakeSheets();
  setSheetsApi(sheet);
});

const customer = (id: string, email: string, over = {}) => {
  const { row: _row, ...rest } = makeCustomer({ id, email, pass_code: `pass-${id}`, ...over });
  return rest;
};

describe("customers", () => {
  it("stores what a student typed exactly, including leading zeros and formulas", async () => {
    await insertCustomer(customer("c1", "a@example.com", { whatsapp: "0812345678", notes: "=1+1", student_id: "0012345" }));
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.customers[0].whatsapp).toBe("0812345678");
    expect(snap.customers[0].notes).toBe("=1+1");
    expect(snap.customers[0].student_id).toBe("0012345");
    expect(snap.customers[0].row).toBe(2);
  });

  it("changes the right record after someone sorted the sheet and added a column", async () => {
    await insertCustomer(customer("c1", "a@example.com"));
    await insertCustomer(customer("c2", "b@example.com"));
    await insertCustomer(customer("c3", "c@example.com"));
    sheet.insertColumn(TABS.customers, 2, "my notes", "keep me");
    sheet.reverseRows(TABS.customers);

    const updated = await patchCustomer("c2", { whatsapp: "+66999999999" });
    expect(updated.whatsapp).toBe("+66999999999");

    const snap = await loadSnapshot({ fresh: true });
    const byId = Object.fromEntries(snap.customers.map((c) => [c.id, c]));
    expect(byId.c2.whatsapp).toBe("+66999999999");
    expect(byId.c1.whatsapp).toBe("+66812345678");
    expect(byId.c3.whatsapp).toBe("+66812345678");
    expect(byId.c2.email).toBe("b@example.com");
    const row = sheet.findRow(TABS.customers, "id", "c2");
    expect(sheet.cell(TABS.customers, row, "my notes")).toBe("keep me");
  });

  it("keeps only the first registration for a Google account", async () => {
    await insertCustomer(customer("c1", "a@example.com", { name: "First" }));
    await insertCustomer(customer("c2", "A@Example.com", { name: "Second" }));
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.customers.map((c) => c.name)).toEqual(["First"]);
  });

  it("keeps every walk-in, who have no sign-in email", async () => {
    await insertCustomer(customer("w1", "", { source: "walk-in" }));
    await insertCustomer(customer("w2", "", { source: "walk-in" }));
    expect((await loadSnapshot({ fresh: true })).customers.length).toBe(2);
  });

  it("refuses to change a customer that is not in the sheet", async () => {
    await expect(patchCustomer("nope", { name: "x" })).rejects.toThrow(/not found/i);
  });
});

describe("claims", () => {
  it("reads claims in sheet order and updates one by its ID", async () => {
    const { row: _r1, ...a } = makeClaim({ claim_id: "b1", customer_id: "c1" });
    const { row: _r2, ...b } = makeClaim({ claim_id: "b2", customer_id: "c2", time: "08:45" });
    await insertClaim(a);
    await insertClaim(b);
    sheet.reverseRows(TABS.bookings);

    await patchClaim("b1", { status: "confirmed", decided_by: "staff@example.com" });
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.claims.map((c) => [c.claim_id, c.row, c.status])).toEqual([
      ["b2", 2, "held"],
      ["b1", 3, "confirmed"],
    ]);
  });

  it("treats a status it does not know as cancelled, and accepts a time typed by a person", async () => {
    sheet.addRow(TABS.bookings, ["b9", "c9", "N", "n@example.com", "2027-01-20", "8:30 AM", "paid??"]);
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.claims[0].status).toBe("cancelled");
    expect(snap.claims[0].time).toBe("08:30");
  });
});

describe("settings, slots and staff", () => {
  it("uses a price from the sheet over the built-in one", async () => {
    sheet.addRow(TABS.settings, ["package_price", "349", ""]);
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.settings.package_price).toBe(349);
    expect(snap.settings.deposit_amount).toBe(100);
  });

  it("reads slots in time order, skips rows it cannot read and marks closed ones", async () => {
    sheet.addRow(TABS.slots, ["2027-01-20", "1:15 PM", "yes"]);
    sheet.addRow(TABS.slots, ["2027-01-20", "08:30", "yes"]);
    sheet.addRow(TABS.slots, ["tomorrow", "08:45", "yes"]);
    sheet.addRow(TABS.slots, ["2027-01-20", "09:00", "no"]);
    sheet.addRow(TABS.slots, ["2027-01-20", "08:30", "yes"]); // repeated
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.slots).toEqual([
      { date: "2027-01-20", time: "08:30", open: true, product: "studio" as const },
      { date: "2027-01-20", time: "09:00", open: false, product: "studio" as const },
      { date: "2027-01-20", time: "13:15", open: true, product: "studio" as const },
    ]);
  });

  it("matches staff emails whatever their capitalisation", async () => {
    sheet.addRow(TABS.staff, [" Staff@Example.com ", "A"]);
    const snap = await loadSnapshot({ fresh: true });
    expect(snap.staff.has("staff@example.com")).toBe(true);
  });

  it("says which column is missing when a header was renamed", async () => {
    const rows = sheet.tabs.get(TABS.customers)!;
    rows[0][rows[0].indexOf("whatsapp")] = "phone";
    await expect(loadSnapshot({ fresh: true })).rejects.toThrow(/Customers.*whatsapp/);
  });
});

describe("snapshot cache", () => {
  it("serves repeat reads from memory, and shows a write without reading the sheet again", async () => {
    await loadSnapshot({ fresh: true });
    const before = sheet.reads;
    await loadSnapshot();
    await loadSnapshot();
    expect(sheet.reads).toBe(before);

    // A write used to throw the copy in memory away. Now the write is put into it.
    await insertCustomer(customer("c1", "a@example.com"));
    const readsAfterWrite = sheet.reads;
    const snap = await loadSnapshot();
    expect(sheet.reads).toBe(readsAfterWrite);
    expect(snap.customers.length).toBe(1);
  });
});

describe("slips", () => {
  it("stores an image across cells of at most 50,000 characters and reads it back identical", async () => {
    const img = randomBytes(109_614);
    await insertSlip({ slip_id: "s1", customer_id: "c1", claim_id: "b1", created_at: "2027-01-10T10:00:00+07:00", bytes: img });
    const row = sheet.tabs.get(TABS.slips)![1];
    expect(row[5]).toBe("3");
    expect(Math.max(...row.slice(6).map((c) => c.length))).toBeLessThanOrEqual(50_000);
    expect((await readSlip("s1"))?.equals(img)).toBe(true);
  });

  it("returns nothing for a slip that does not exist", async () => {
    expect(await readSlip("missing")).toBeNull();
  });
});
