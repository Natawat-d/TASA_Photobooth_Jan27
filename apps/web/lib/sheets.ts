// The only module that talks to the Google Sheets API. Everything is written in RAW mode:
// in the sheet's normal mode "0812345678" loses its zero and "=1+1" becomes 2.

export interface SheetsApi {
  /** Reads several ranges in one request. Each result is rows of cells as text. */
  batchGet(ranges: string[]): Promise<string[][][]>;
  /** Adds rows after the last row of a tab. Returns the row number the first one landed on. */
  append(tab: string, rows: string[][]): Promise<number>;
  /** Writes single cells of one row. `col` is 0-based. */
  updateCells(tab: string, row: number, cells: { col: number; value: string }[]): Promise<void>;
}

export type Requester = (url: string, init?: { method?: string; body?: string }) => Promise<unknown>;

/** 0 → A, 25 → Z, 26 → AA */
export function colLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** A range in A1 notation with the tab name quoted, e.g. tabRange("Slips", "A:A") → 'Slips'!A:A */
export function tabRange(tab: string, a1?: string): string {
  const quoted = `'${tab.replace(/'/g, "''")}'`;
  return a1 ? `${quoted}!${a1}` : quoted;
}

/**
 * One tab. `columnCount` is how wide its grid is (0 when Google did not say); `protections`
 * are the descriptions of its protected ranges ("" for one without).
 */
export type SheetMeta = { sheetId: number; title: string; columnCount: number; protections: string[] };

/**
 * How many columns a tab must gain so that `needed` columns fit. Google refuses to write past
 * the edge of a tab's grid, so a tab made by an older version must be widened before a new
 * header goes in. 0 when it fits, or when its width is not known.
 */
export function columnsShort(columnCount: number, needed: number): number {
  if (!columnCount) return 0;
  return Math.max(0, needed - columnCount);
}

export type RestSheets = SheetsApi & {
  /** The tabs of the spreadsheet and their protections. Used only by the scripts. */
  meta(): Promise<SheetMeta[]>;
  /** Structural changes (add a tab, format cells). Used only by the setup script. */
  batchUpdate(requests: unknown[]): Promise<void>;
};

export function createRestSheets(request: Requester, spreadsheetId: string): RestSheets {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;

  return {
    async batchGet(ranges) {
      const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
      const data = (await request(`${base}/values:batchGet?${query}&valueRenderOption=FORMATTED_VALUE`)) as {
        valueRanges?: { values?: string[][] }[];
      };
      return ranges.map((_, i) => data.valueRanges?.[i]?.values ?? []);
    },

    async append(tab, rows) {
      const url =
        `${base}/values/${encodeURIComponent(tabRange(tab))}:append` +
        `?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
      const data = (await request(url, { method: "POST", body: JSON.stringify({ values: rows }) })) as {
        updates?: { updatedRange?: string };
      };
      const match = data.updates?.updatedRange?.match(/![A-Z]+(\d+)/);
      return match ? Number(match[1]) : 0;
    },

    async updateCells(tab, row, cells) {
      if (cells.length === 0) return;
      const body = {
        valueInputOption: "RAW",
        data: cells.map((c) => ({ range: tabRange(tab, `${colLetter(c.col)}${row}`), values: [[c.value]] })),
      };
      await request(`${base}/values:batchUpdate`, { method: "POST", body: JSON.stringify(body) });
    },

    async meta() {
      const fields = "sheets(properties(sheetId,title,gridProperties(columnCount)),protectedRanges(protectedRangeId,description))";
      const data = (await request(`${base}?fields=${fields}`)) as {
        sheets?: {
          properties: { sheetId: number; title: string; gridProperties?: { columnCount?: number } };
          protectedRanges?: { protectedRangeId?: number; description?: string }[];
        }[];
      };
      return (data.sheets ?? []).map((s) => ({
        sheetId: s.properties.sheetId,
        title: s.properties.title,
        columnCount: s.properties.gridProperties?.columnCount ?? 0,
        protections: (s.protectedRanges ?? []).map((p) => p.description ?? ""),
      }));
    },

    async batchUpdate(requests) {
      if (requests.length === 0) return;
      await request(`${base}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) });
    },
  };
}
