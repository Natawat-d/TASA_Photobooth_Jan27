import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The poster on the home page is the file public/poster.jpg. A person who taps it gets this very file, on
// mobile data, and it is kept in the repository: a poster saved straight from a design tool is many megabytes.
const POSTER = fileURLToPath(new URL("../public/poster.jpg", import.meta.url));
const MAX_BYTES = 1_500_000;

/** Width and height of a JPEG, read from its start-of-frame block. */
function jpegSize(file: Buffer): { width: number; height: number } {
  let at = 2;
  while (at + 9 < file.length) {
    if (file[at] !== 0xff) throw new Error("not a JPEG block");
    const kind = file[at + 1];
    const frame = kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc;
    if (frame) return { height: file.readUInt16BE(at + 5), width: file.readUInt16BE(at + 7) };
    at += 2 + file.readUInt16BE(at + 2);
  }
  throw new Error("no size found");
}

describe("the poster on the home page", () => {
  it("is a JPEG picture light enough for a phone", () => {
    const file = readFileSync(POSTER);
    expect([file[0], file[1]], "public/poster.jpg must be a JPEG").toEqual([0xff, 0xd8]);
    expect(file.length, `public/poster.jpg is ${Math.round(file.length / 1000)} KB: save it smaller (about 1,600 pixels wide)`).toBeLessThan(MAX_BYTES);
  });

  it("is sharp enough to read when a person opens it full size", () => {
    expect(jpegSize(readFileSync(POSTER)).width).toBeGreaterThanOrEqual(1200);
  });
});
