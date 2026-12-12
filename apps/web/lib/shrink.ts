// Makes a payment-slip picture small enough to keep in the sheet. Runs in the browser.

/** A little under the server's limit, so a slip that passes here is never refused there. */
const TARGET_BYTES = 280_000;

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
 * Turns any picture the browser can open into a JPEG at most 800 px on its long side.
 * Returns a data URL ready to upload.
 */
export async function shrinkToJpeg(file: File): Promise<string> {
  let picture: Awaited<ReturnType<typeof decode>>;
  try {
    picture = await decode(file);
  } catch {
    throw new Error("This picture could not be opened. Please take a screenshot of your slip and choose that instead.");
  }
  if (!picture.width || !picture.height) {
    throw new Error("This picture could not be opened. Please take a screenshot of your slip and choose that instead.");
  }
  for (const maxSide of [800, 640]) {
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
      if (dataUrl.startsWith("data:image/jpeg") && dataUrlBytes(dataUrl) <= TARGET_BYTES) return dataUrl;
    }
  }
  throw new Error("This picture is too detailed to upload. Please take a screenshot of your slip and choose that instead.");
}
