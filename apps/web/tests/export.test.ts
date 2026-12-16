// Every record as a CSV file staff can open in Excel: orders, bookings, quick sales, stock,
// bags and the Log tab.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportRoute } from "@/app/api/staff/export/[kind]/route";
import { buildExport, toCsv } from "@/lib/export";
import { TABS } from "@/lib/schema";
import { addSaleToBill, addStock, progress, recordSale, register, saveOrder } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

// Only the sign-in cookie is replaced. The route, the session rules and the store are the real ones.
const signedIn = vi.hoisted(() => ({ email: "" }));
vi.mock("@/auth", () => ({
  auth: async () => (signedIn.email ? { user: { email: signedIn.email, name: "" } } : null),
}));

const STAFF = "staff@example.com";
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
/** The CSV back as rows, without the byte-order mark, for checking. */
const rowsOf = (csv: string) => csv.replace(/^﻿/, "").trimEnd().split("\r\n").map((l) => l.split(","));

describe("toCsv", () => {
  it("starts with a byte-order mark and ends lines with CRLF, so Excel reads Thai and ฿", () => {
    const csv = toCsv(["a", "b"], [["ก", "1 ฿"]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe("﻿a,b\r\nก,1 ฿\r\n");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(toCsv(["x"], [['he said "hi", then\nleft']])).toBe('﻿x\r\n"he said ""hi"", then\nleft"\r\n');
  });

  it("keeps a typed formula as text, but numbers as numbers", () => {
    expect(toCsv(["note", "qty"], [["=HYPERLINK(1)", -2], ["+66812345678", 3], ["@x", 0]])).toBe("﻿note,qty\r\n'=HYPERLINK(1),-2\r\n'+66812345678,3\r\n'@x,0\r\n");
  });
});

describe("buildExport", () => {
  let sheet: FakeSheets;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-20T09:00:00+07:00"));
    sheet = new FakeSheets();
    setSheetsApi(sheet);
  });
  afterEach(() => void vi.useRealTimers());

  it("orders: one row per session with the prints, the money and what is owed", async () => {
    const ann = await register("ann@example.com", details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    await saveOrder(ann.id, { all_prints: 3, free_prints: 1, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 0, note: "paid, thanks", balance_paid: 300 }, STAFF);
    const out = buildExport("orders", await loadSnapshot({ fresh: true }), Date.now())!;
    expect(out.filename).toBe("tasa-orders-2027-01-20.csv");
    const [header, row] = rowsOf(out.csv);
    const at = (name: string) => row[header.indexOf(name)];
    expect(at("name")).toBe("Ann");
    expect(at("queue_no")).toBe("1");
    expect([at("all_prints"), at("free_prints"), at("luxury_frames")]).toEqual(["3", "1", "1"]);
    expect([at("due"), at("paid_at_booth"), at("paid_by_slip"), at("owed")]).toEqual(["459", "300", "0", "159"]);
    expect(out.csv).toContain('"paid, thanks"');
  });

  it("leaves out records removed from the sheet (their id was blanked)", async () => {
    await register("ann@example.com", details("Ann"));
    await sheet.updateCells(TABS.customers, sheet.findRow(TABS.customers, "name", "Ann"), [{ col: 0, value: "" }]);
    const out = buildExport("orders", await loadSnapshot({ fresh: true }), Date.now())!;
    expect(rowsOf(out.csv)).toHaveLength(1); // the header only
  });

  it("quick sales and stock: every line, minus numbers kept", async () => {
    await recordSale({ minimal_frames: 1, luxury_frames: 0, extra_prints: 2, external_prints: 0, method: "cash", note: "" }, STAFF);
    await addStock({ item: "paper", qty: -1, note: "spoiled" }, STAFF);
    const snap = await loadSnapshot({ fresh: true });
    const sales = rowsOf(buildExport("quick_sales", snap, Date.now())!.csv);
    expect(sales[0]).toContain("total");
    expect(sales[1][sales[0].indexOf("total")]).toBe("140");
    const stock = rowsOf(buildExport("stock", snap, Date.now())!.csv);
    expect(stock[0]).toEqual(["at", "by", "item", "qty", "note"]);
    expect(stock[1].slice(1)).toEqual([STAFF, "paper", "-1", "spoiled"]);
  });

  it("the log: the Log tab's lines as they are", async () => {
    const log = [["at", "actor", "customer_id", "name", "round", "action", "before"], ["2027-01-20T09:00:00+07:00", STAFF, "C-1", "Ann", "1", "reset", "x"]];
    const out = buildExport("log", await loadSnapshot({ fresh: true }), Date.now(), log)!;
    expect(rowsOf(out.csv)).toEqual(log);
  });

  it("knows only its own kinds", async () => {
    expect(buildExport("passwords", await loadSnapshot({ fresh: true }), Date.now())).toBeNull();
  });
});

describe("the download route", () => {
  let sheet: FakeSheets;
  const get = (kind: string) => exportRoute(new Request(`http://localhost/api/staff/export/${kind}`), { params: Promise.resolve({ kind }) });
  beforeEach(() => {
    sheet = new FakeSheets();
    setSheetsApi(sheet);
    sheet.addRow(TABS.staff, [STAFF, "Staff"]);
    signedIn.email = STAFF;
  });
  afterEach(() => void (signedIn.email = ""));

  it("hands staff a CSV file to save", async () => {
    await register("ann@example.com", details("Ann"));
    const res = await get("orders");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="tasa-orders-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(await res.text()).toContain("Ann");
  });

  it("reads the Log tab for the log", async () => {
    await addStock({ item: "paper", qty: 5, note: "box" }, STAFF);
    await register("ann@example.com", details("Ann"));
    const ann = (await loadSnapshot({ fresh: true })).customers[0];
    await progress(ann.id, "arrive", STAFF);
    await addSaleToBill(ann.id, { minimal_frames: 0, luxury_frames: 1, extra_prints: 0, external_prints: 0, note: "" }, STAFF);
    const rows = rowsOf(await (await get("log")).text());
    expect(rows[0]).toEqual(["at", "actor", "customer_id", "name", "round", "action", "before"]);
    expect(rows.find((r) => r.includes("bill_sale"))).toContain("Ann");
  });

  it("is for staff only, and knows only its own kinds", async () => {
    expect((await get("nothing")).status).toBe(404);
    signedIn.email = "ann@example.com";
    expect((await get("orders")).status).toBe(403);
    signedIn.email = "";
    expect((await get("orders")).status).toBe(401);
  });
});

describe("the stock log on the Sales page", () => {
  it("lists every stock line, newest first, with who and why", async () => {
    setSheetsApi(new FakeSheets());
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2027-01-20T09:00:00+07:00"));
      await addStock({ item: "paper", qty: 40, note: "new box" }, STAFF);
      vi.setSystemTime(new Date("2027-01-20T10:00:00+07:00"));
      await addStock({ item: "luxury_frame", qty: -1, note: "broken" }, STAFF);
      const { moves } = staffView(await loadSnapshot({ fresh: true }), Date.now()).pos;
      expect(moves.map((m) => [m.item, m.qty, m.note, m.by])).toEqual([
        ["luxury_frame", -1, "broken", STAFF],
        ["paper", 40, "new box", STAFF],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
