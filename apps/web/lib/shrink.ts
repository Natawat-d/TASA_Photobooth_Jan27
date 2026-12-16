// Makes a picture small enough to keep in the sheet: a payment slip, or the picture of a
// prop or pose. Runs in the browser.

/** How small a picture must get, and what to say when it cannot. */
export type ShrinkOptions = {
  /** Longest side in pixels to try, largest first. */
  maxSides: number[];
  /** A little under the server's limit, so a picture that passes here is never refused there. */
  targetBytes: number;
  unreadable: string;
  tooDetailed: string;
  /** The phone's browser could not turn the picture into a JPEG at all (often short of memory, or an in-app browser). */
  couldNotMake: string;
};

const SLIP: ShrinkOptions = {
  maxSides: [800, 640, 480, 360],
  targetBytes: 280_000,
  unreadable: "This picture could not be opened. Please take a screenshot of your slip and choose that instead.",
  tooDetailed: "This picture is too detailed to upload. Please take a screenshot of your slip and choose that instead.",
  couldNotMake:
    "Your phone could not prepare this picture. Please close other apps, take a screenshot of your slip and choose the screenshot. If it still fails, open this page in Safari or Chrome (not inside LINE or Facebook), or show the slip to staff at the booth.",
};

/** For the picture staff take of a customer's bags when they are left at the desk. */
export const BAG_PICTURE: ShrinkOptions = {
  maxSides: [800, 640, 480, 360],
  targetBytes: 280_000,
  unreadable: "This picture could not be opened. Please take it again.",
  tooDetailed: "This picture is too detailed to keep. Please take it again from a little further away.",
  couldNotMake: "This tablet could not prepare the picture. Close other apps or tabs and take it again, or save the bag without a picture.",
};

/** For the picture of a prop or pose: shown as a small tile, so 480 px is plenty. */
export const CHOICE_PICTURE: ShrinkOptions = {
  maxSides: [480, 360, 240],
  targetBytes: 140_000,
  unreadable: "This picture could not be opened. Please choose another one.",
  tooDetailed: "This picture is too detailed to keep. Please choose a simpler one.",
  couldNotMake: "This device could not prepare the picture. Close other apps or tabs and try again, or use another device.",
};

export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The size in bytes of the picture inside a base64 data URL. */
export function dataUrlBytes(dataUrl: string): number {
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  if ("createImageBitmap" in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // fall through to the <img> route, which reads a few more formats
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("unreadable"));
      img.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const QUALITIES = [0.72, 0.6, 0.5, 0.4];

export type Encoded = { ok: true; dataUrl: string } | { ok: false; reason: "too_big" | "no_jpeg" };

/**
 * Tries each size, largest first, and at each size lower qualities, until a JPEG is small
 * enough. `encode` draws the picture at that size and returns the data URL (or null). A
 * browser short of memory returns an empty picture ("data:,") instead of a JPEG: that is
 * "no_jpeg", and a smaller size, which needs less memory, is tried next. "too_big" only when
 * real JPEGs stayed over the limit.
 */
export function smallestJpeg(encode: (maxSide: number, quality: number) => string | null, maxSides: number[], targetBytes: number): Encoded {
  let madeJpeg = false;
  for (const maxSide of maxSides) {
    for (const quality of QUALITIES) {
      const dataUrl = encode(maxSide, quality);
      if (!dataUrl || !dataUrl.startsWith("data:image/jpeg")) break; // this size failed: try a smaller one
      madeJpeg = true;
      if (dataUrlBytes(dataUrl) <= targetBytes) return { ok: true, dataUrl };
    }
  }
  return { ok: false, reason: madeJpeg ? "too_big" : "no_jpeg" };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("unreadable"));
    reader.readAsDataURL(file);
  });
}

/**
 * Turns any picture the browser can open into a small JPEG: at most 800 px on its long side
 * for a slip (the default). Returns a data URL ready to upload.
 */
export async function shrinkToJpeg(file: File, opts: ShrinkOptions = SLIP): Promise<string> {
  let picture: Awaited<ReturnType<typeof decode>>;
  try {
    picture = await decode(file);
  } catch {
    throw new Error(opts.unreadable);
  }
  if (!picture.width || !picture.height) {
    throw new Error(opts.unreadable);
  }
  const canvas = document.createElement("canvas");
  let drawnAt = 0;
  const encode = (maxSide: number, quality: number): string | null => {
    if (drawnAt !== maxSide) {
      const { width, height } = fitWithin(picture.width, picture.height, maxSide);
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff"; // a see-through PNG would otherwise turn black
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(picture.source, 0, 0, width, height);
      drawnAt = maxSide;
    }
    try {
      return canvas.toDataURL("image/jpeg", quality);
    } catch {
      return null;
    }
  };
  let out: Encoded;
  try {
    out = smallestJpeg(encode, opts.maxSides, opts.targetBytes);
  } finally {
    // Give the memory back at once: phones run out of it when pictures pile up.
    canvas.width = 0;
    canvas.height = 0;
    if ("close" in picture.source && typeof picture.source.close === "function") picture.source.close();
  }
  if (out.ok) return out.dataUrl;
  // The phone could not make a JPEG: a JPEG file that is small enough already can go as it is.
  if (out.reason === "no_jpeg" && file.type === "image/jpeg" && file.size <= opts.targetBytes) {
    const dataUrl = await readAsDataUrl(file).catch(() => "");
    if (dataUrl.startsWith("data:image/jpeg")) return dataUrl;
  }
  throw new Error(out.reason === "too_big" ? opts.tooDetailed : opts.couldNotMake);
}
