import { headers } from "next/headers";

/** This site's own address, for links and QR codes built while rendering a page. */
export async function siteOrigin(): Promise<string> {
  const fixed = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
