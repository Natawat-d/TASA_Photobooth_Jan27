import { describe, expect, it, vi } from "vitest";

const { googleFetch } = vi.hoisted(() => ({ googleFetch: vi.fn() }));
vi.mock("@/lib/google", () => ({ googleFetch }));

import { dayOfFolderName, findCustomerFolder, matchFolder } from "@/lib/drive";

const folders = [
  { id: "1", name: "Ann Lee", link: "https://drive.example/1" },
  { id: "2", name: "Ann Lee Family", link: "https://drive.example/2" },
  { id: "3", name: "Somchai", link: "https://drive.example/3" },
  { id: "4", name: "Ben Carter", link: "https://drive.example/4" },
];

describe("matchFolder", () => {
  it("prefers the folder named exactly like the customer", () => {
    expect(matchFolder("ann lee", folders)?.id).toBe("1");
  });
  it("accepts a folder whose name contains the customer's name", () => {
    expect(matchFolder("Lee Family", folders)?.id).toBe("2");
  });
  it("accepts a folder named with part of the customer's name", () => {
    expect(matchFolder("Somchai Jaidee", folders)?.id).toBe("3");
  });
  it("falls back to shared words", () => {
    expect(matchFolder("Carter Ben", folders)?.id).toBe("4");
  });
  it("finds nothing for a stranger or a name too short to trust", () => {
    expect(matchFolder("Zed", folders)).toBeNull();
    expect(matchFolder("a", folders)).toBeNull();
  });
});

// The photos folder as the team keeps it: one folder per booth day ("15-12-2026"), and in it
// one folder per customer, often with a number in front ("000-test", "05-Arun Wattana").
describe("folders kept by day", () => {
  it("reads a day folder's name in the ways people write a date", () => {
    expect(dayOfFolderName("15-12-2026")).toBe("2026-12-15");
    expect(dayOfFolderName("5.1.2027")).toBe("2027-01-05");
    expect(dayOfFolderName("2026-12-16")).toBe("2026-12-16");
    expect(dayOfFolderName(" 16_12_2026 ")).toBe("2026-12-16");
    expect(dayOfFolderName("32-12-2026")).toBeNull();
    expect(dayOfFolderName("Ann Lee")).toBeNull();
    expect(dayOfFolderName("AUG2026")).toBeNull();
  });

  it("matches a name written with dashes or a number in front", () => {
    const f = [
      { id: "t", name: "000-test", link: "" },
      { id: "a", name: "05-Arun_Wattana", link: "" },
    ];
    expect(matchFolder("Test", f)?.id).toBe("t");
    expect(matchFolder("Arun Wattana", f)?.id).toBe("a");
    expect(matchFolder("Wattana", f)?.id).toBe("a");
    // A number alone is not a name: "05" does not match someone because of the number.
    expect(matchFolder("Ben 05", [{ id: "x", name: "05-Somchai", link: "" }])).toBeNull();
  });

  it("prefers the folder of the customer's own day when the same name is on two days", () => {
    const f = [
      { id: "16", name: "Ann Lee", link: "", day: "2026-12-16" },
      { id: "17", name: "Ann Lee", link: "", day: "2026-12-17" },
    ];
    expect(matchFolder("Ann Lee", f, "2026-12-17")?.id).toBe("17");
    expect(matchFolder("Ann Lee", f, "2026-12-16")?.id).toBe("16");
  });

  it("looks inside the day folders as well as the main folder", async () => {
    const tree: Record<string, { id: string; name: string }[]> = {
      main: [
        { id: "d15", name: "15-12-2026" },
        { id: "d16", name: "16-12-2026" },
        { id: "old", name: "Somchai Jaidee" },
      ],
      d15: [{ id: "t", name: "000-test" }],
      d16: [{ id: "arun", name: "05-Arun Wattana" }],
    };
    googleFetch.mockImplementation(async (url: string) => {
      const parent = decodeURIComponent(new URL(url).searchParams.get("q") ?? "").match(/'([^']+)' in parents/)?.[1] ?? "";
      return { files: (tree[parent] ?? []).map((f) => ({ ...f, webViewLink: `https://drive.example/${f.id}` })) };
    });
    expect((await findCustomerFolder("main", "Arun Wattana", true, "2026-12-16"))?.link).toBe("https://drive.example/arun");
    expect((await findCustomerFolder("main", "Test", true))?.id).toBe("t");
    // A customer folder kept straight in the main folder is still found.
    expect((await findCustomerFolder("main", "Somchai Jaidee", true))?.id).toBe("old");
    // Only folders named like a day are opened: not every customer folder.
    const opened = googleFetch.mock.calls.map(([u]) => decodeURIComponent(new URL(u as string).searchParams.get("q") ?? "").match(/'([^']+)'/)?.[1]);
    expect(new Set(opened)).toEqual(new Set(["main", "d15", "d16"]));
  });
});
