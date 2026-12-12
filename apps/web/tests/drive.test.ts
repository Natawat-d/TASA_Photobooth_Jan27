import { describe, expect, it } from "vitest";
import { matchFolder } from "@/lib/drive";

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
