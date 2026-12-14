import { choiceImage } from "@/lib/choiceImages";
import { HttpError, route } from "@/lib/http";

/**
 * The picture of a prop or pose. Open to anyone: customers see these on their pass without
 * signing in. The address carries a version (see `choiceImageUrl`), so the picture behind
 * one address never changes and may be kept for a long time.
 */
export const GET = route(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const bytes = await choiceImage(id);
  if (!bytes) throw new HttpError(404, "not_found", "There is no such picture.");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=86400, s-maxage=604800, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
