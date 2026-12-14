import { describe, expect, it } from "vitest";
import { colLetter, columnsShort, createRestSheets } from "@/lib/sheets";

type Call = { url: string; method: string; body: unknown };

function recorder(reply: unknown) {
  const calls: Call[] = [];
  const request = async (url: string, init?: { method?: string; body?: string }) => {
    calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : undefined });
    return reply;
  };
  return { calls, request };
}

describe("colLetter", () => {
  it.each([
    [0, "A"],
    [25, "Z"],
    [26, "AA"],
    [33, "AH"],
    [701, "ZZ"],
  ])("turns column %i into %s", (index, letters) => {
    expect(colLetter(index)).toBe(letters);
  });
});

describe("REST calls", () => {
  it("appends in RAW mode and reports the row the data landed on", async () => {
    const { calls, request } = recorder({ updates: { updatedRange: "'Customers'!A12:AH12" } });
    const row = await createRestSheets(request, "SHEET").append("Customers", [["0812345678", "=1+1"]]);
    expect(row).toBe(12);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toContain("/spreadsheets/SHEET/values/");
    expect(calls[0].url).toContain(":append");
    expect(calls[0].url).toContain("valueInputOption=RAW");
    expect(calls[0].url).toContain("insertDataOption=INSERT_ROWS");
    expect(calls[0].body).toEqual({ values: [["0812345678", "=1+1"]] });
  });

  it("updates single cells in RAW mode, one range per cell", async () => {
    const { calls, request } = recorder({});
    await createRestSheets(request, "SHEET").updateCells("Test Tab", 7, [
      { col: 0, value: "a" },
      { col: 27, value: "b" },
    ]);
    expect(calls[0].url).toContain("/values:batchUpdate");
    expect(calls[0].body).toEqual({
      valueInputOption: "RAW",
      data: [
        { range: "'Test Tab'!A7", values: [["a"]] },
        { range: "'Test Tab'!AB7", values: [["b"]] },
      ],
    });
  });

  it("reads several ranges in one request and fills in ranges that came back empty", async () => {
    const { calls, request } = recorder({ valueRanges: [{ values: [["x"]] }, {}] });
    const out = await createRestSheets(request, "SHEET").batchGet(["'A'", "'B'!A:A"]);
    expect(out).toEqual([[["x"]], []]);
    expect(calls.length).toBe(1);
    expect(calls[0].url).toContain("values:batchGet");
    expect(calls[0].url).toContain(`ranges=${encodeURIComponent("'A'")}`);
    expect(calls[0].url).toContain(`ranges=${encodeURIComponent("'B'!A:A")}`);
  });

  it("does nothing when there are no cells to update", async () => {
    const { calls, request } = recorder({});
    await createRestSheets(request, "SHEET").updateCells("T", 2, []);
    expect(calls.length).toBe(0);
  });

  it("lists the tabs with the descriptions of their protected ranges", async () => {
    const { calls, request } = recorder({
      sheets: [
        {
          properties: { sheetId: 0, title: "Customers", gridProperties: { columnCount: 38 } },
          protectedRanges: [{ protectedRangeId: 7, description: "TASA site: written by the booking site." }, { protectedRangeId: 8 }],
        },
        { properties: { sheetId: 42, title: "Slots" } },
      ],
    });
    const meta = await createRestSheets(request, "SHEET").meta();
    expect(meta).toEqual([
      // A protection saved without a description comes back from Google with no description at all.
      { sheetId: 0, title: "Customers", columnCount: 38, protections: ["TASA site: written by the booking site.", ""] },
      { sheetId: 42, title: "Slots", columnCount: 0, protections: [] },
    ]);
    expect(calls.length).toBe(1);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url).toBe(
      "https://sheets.googleapis.com/v4/spreadsheets/SHEET" +
        "?fields=sheets(properties(sheetId,title,gridProperties(columnCount)),protectedRanges(protectedRangeId,description))",
    );
  });

  it("says how many columns a tab must gain before headers can be written past its edge", () => {
    expect(columnsShort(38, 46)).toBe(8); // the real Customers tab on 14 Dec 2026
    expect(columnsShort(50, 46)).toBe(0);
    expect(columnsShort(46, 46)).toBe(0);
    expect(columnsShort(0, 46)).toBe(0); // not known: leave it to the write
  });

  it("lists no tabs when the reply has none", async () => {
    const { request } = recorder({});
    expect(await createRestSheets(request, "SHEET").meta()).toEqual([]);
  });
});
