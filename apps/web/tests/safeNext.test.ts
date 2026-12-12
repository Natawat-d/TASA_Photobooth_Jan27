import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safeNext";

describe("safeNext", () => {
  it.each([
    "/me",
    "/staff",
    "/staff?pass=abc",
    "/pass/Xy_-9",
    "/staff/schedule?day=2027-01-20",
    "/me#slot",
    "/staff?pass=a%2Fb", // an encoded slash inside a value is still a path on this site
  ])("keeps a path on this site: %s", (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each([
    ["nothing given", undefined],
    ["null", null],
    ["an empty value", ""],
    ["a full address", "https://evil.example"],
    ["an address without the scheme", "//evil.example"],
    ["a backslash, which browsers read as a slash", "/\\evil.example"],
    ["an encoded tab, which browsers drop", "/%09/evil.example"],
    ["a real tab", "/\t/evil.example"],
    ["an encoded line break", "/%0a/evil.example"],
    ["a real line break", "/\n/evil.example"],
    ["a carriage return", "/\r/evil.example"],
    ["an encoded backslash", "/%5Cevil.example"],
    ["an encoded second slash", "/%2Fevil.example"],
    ["a script address", "javascript:alert(1)"],
    ["broken encoding", "/%E0%A4%A"],
    ["a space", "/me now"],
    ["an encoded space", "/me%20now"],
    ["an encoded null character", "/%00/evil.example"],
    ["a path that does not start with a slash", "me"],
    ["three slashes", "///evil.example"],
    // These stay on this site as written, but the path they resolve to starts with two slashes.
    ["a dot before a second slash", "/.//evil.example"],
    ["a step back before a second slash", "/x/..//evil.example"],
    ["an encoded dot before a second slash", "/%2e//evil.example"],
    ["a non-breaking space", "/\u00a0/evil.example"],
  ])("falls back to /me for %s", (_what, value) => {
    expect(safeNext(value)).toBe("/me");
  });

  it("falls back to /me when the address has the value twice", () => {
    // ?callbackUrl=/a&callbackUrl=/b reaches the page as a list, whatever its type says.
    expect(safeNext(["/staff", "//evil.example"] as unknown as string)).toBe("/me");
  });

  it("returns the path as the browser will read it", () => {
    expect(safeNext("/staff/../me")).toBe("/me");
    expect(safeNext("/a/./b?x=1#y")).toBe("/a/b?x=1#y");
  });

  it("never returns anything that leaves this site", () => {
    const tries = ["/", "/.", "/..", "/../..", "/./", "/.//evil.example", "/..//evil.example", "/?//evil.example", "/#//evil.example", "/@evil.example", "/:80", "/%2e%2e//evil.example", "/x/..//evil.example"];
    for (const t of tries) {
      const out = safeNext(t);
      expect(out.startsWith("/"), `${t} → ${out}`).toBe(true);
      expect(out.startsWith("//"), `${t} → ${out}`).toBe(false);
      expect(new URL(out, "https://tasa.example").origin, `${t} → ${out}`).toBe("https://tasa.example");
    }
  });
});
