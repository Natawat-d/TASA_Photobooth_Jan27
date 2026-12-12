import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { MAX_SLIP_BYTES, SlipError, chunkBase64, joinChunks, parseSlipUpload } from "@/lib/slips";

function fakeJpeg(bytes: number): Buffer {
  const b = randomBytes(bytes);
  b[0] = 0xff;
  b[1] = 0xd8;
  b[2] = 0xff;
  return b;
}

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return e instanceof SlipError ? e.code : `other: ${String(e)}`;
  }
  return "no error";
}

describe("chunkBase64", () => {
  it("splits a 109,614-byte image into 3 pieces of at most 50,000 characters", () => {
    const b64 = fakeJpeg(109_614).toString("base64");
    expect(b64.length).toBe(146_152);
    const chunks = chunkBase64(b64);
    expect(chunks.length).toBe(3);
    expect(Math.max(...chunks.map((c) => c.length))).toBeLessThanOrEqual(50_000);
  });

  it("rebuilds exactly the bytes that went in", () => {
    const img = fakeJpeg(109_614);
    expect(joinChunks(chunkBase64(img.toString("base64"))).equals(img)).toBe(true);
  });
});

describe("parseSlipUpload", () => {
  it("accepts a JPEG sent as a data URL or as bare base64", () => {
    const img = fakeJpeg(2_000);
    const b64 = img.toString("base64");
    expect(parseSlipUpload(`data:image/jpeg;base64,${b64}`).equals(img)).toBe(true);
    expect(parseSlipUpload(b64).equals(img)).toBe(true);
  });

  it("refuses a file that is not a JPEG", () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), randomBytes(2_000)]);
    expect(codeOf(() => parseSlipUpload(png.toString("base64")))).toBe("not_jpeg");
    expect(codeOf(() => parseSlipUpload(`data:image/png;base64,${png.toString("base64")}`))).toBe("not_jpeg");
  });

  it("refuses an image over the size cap", () => {
    expect(MAX_SLIP_BYTES).toBe(300_000);
    expect(codeOf(() => parseSlipUpload(fakeJpeg(MAX_SLIP_BYTES + 1).toString("base64")))).toBe("too_large");
    expect(codeOf(() => parseSlipUpload(fakeJpeg(MAX_SLIP_BYTES).toString("base64")))).toBe("no error");
  });

  it("refuses text that is not base64, and empty uploads", () => {
    expect(codeOf(() => parseSlipUpload("not base64 at all!"))).toBe("invalid");
    expect(codeOf(() => parseSlipUpload(""))).toBe("invalid");
  });
});
