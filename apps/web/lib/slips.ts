// Payment slips are stored in the sheet as base64 text. A cell holds at most 50,000
// characters, so the text is split across consecutive cells of one row.

export const MAX_CELL_CHARS = 50_000;
export const MAX_SLIP_BYTES = 300_000;
/** Enough cells for the largest slip the server accepts: 300,000 bytes → 400,000 characters. */
export const MAX_SLIP_CHUNKS = Math.ceil((Math.ceil(MAX_SLIP_BYTES / 3) * 4) / MAX_CELL_CHARS);

export type SlipErrorCode = "invalid" | "not_jpeg" | "too_large";

export class SlipError extends Error {
  constructor(
    public code: SlipErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SlipError";
  }
}

type UploadWords = { notJpeg: string; unreadable: string; tooLarge: string };

/** Checks an uploaded JPEG and returns its bytes. Accepts a data URL or bare base64. */
export function parseJpegUpload(input: string, maxBytes: number, words: UploadWords): Buffer {
  let b64 = (input ?? "").trim();
  const dataUrl = b64.match(/^data:([^;,]+);base64,(.*)$/s);
  if (dataUrl) {
    if (dataUrl[1].toLowerCase() !== "image/jpeg") {
      throw new SlipError("not_jpeg", words.notJpeg);
    }
    b64 = dataUrl[2];
  }
  b64 = b64.replace(/\s+/g, "");
  if (b64.length < 8 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    throw new SlipError("invalid", words.unreadable);
  }
  const bytes = Buffer.from(b64, "base64");
  if (bytes.length > maxBytes) {
    throw new SlipError("too_large", words.tooLarge);
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new SlipError("not_jpeg", words.notJpeg);
  }
  return bytes;
}

/** Checks an uploaded slip and returns its bytes. Accepts a data URL or bare base64. */
export function parseSlipUpload(input: string): Buffer {
  return parseJpegUpload(input, MAX_SLIP_BYTES, {
    notJpeg: "The slip must be a JPEG image.",
    unreadable: "The slip could not be read. Please choose the image again.",
    tooLarge: "The slip image is too large.",
  });
}

export function chunkBase64(b64: string, size: number = MAX_CELL_CHARS): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += size) chunks.push(b64.slice(i, i + size));
  return chunks;
}

export function joinChunks(chunks: string[]): Buffer {
  return Buffer.from(chunks.join(""), "base64");
}
