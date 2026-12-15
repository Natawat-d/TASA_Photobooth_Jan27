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
};

const SLIP: ShrinkOptions = {
  maxSides: [800, 640],
  targetBytes: 280_000,
  unreadable: "This picture could not be opened. Please take a screenshot of your slip and choose that instead.",
  tooDetailed: "This picture is too detailed to upload. Please take a screenshot of your slip and choose that instead.",
};

/** For the picture staff take of a customer's bags when they are left at the desk. */
export const BAG_PICTURE: ShrinkOptions = {
  maxSides: [800, 640],
  targetBytes: 280_000,
  unreadable: "This picture could not be opened. Please take it again.",
  tooDetailed: "This picture is too detailed to keep. Please take it again from a little further away.",
};

/** For the picture of a prop or pose: shown as a small tile, so 480 px is plenty. */
export const CHOICE_PICTURE: ShrinkOptions = {
  maxSides: [480, 360],
  targetBytes: 140_000,
  unreadable: "This picture could not be opened. Please choose another one.",
  tooDetailed: "This picture is too detailed to keep. Please choose a simpler one.",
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
  for (const maxSide of opts.maxSides) {
    const { width, height } = fitWithin(picture.width, picture.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#ffffff"; // a see-through PNG would otherwise turn black
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(picture.source, 0, 0, width, height);
    for (const quality of [0.72, 0.6, 0.5, 0.4]) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.startsWith("data:image/jpeg") && dataUrlBytes(dataUrl) <= opts.targetBytes) return dataUrl;
    }
  }
  throw new Error(opts.tooDetailed);
}
