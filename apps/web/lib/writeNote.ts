import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * After a write, the reply carries a short-lived cookie: a signed note of the write (see
 * `writeToken` in store.ts). The next request hands it back, so a server that did not make
 * the write reads the sheet instead of showing a copy from before it. The note is signed
 * because an unsigned one would let anybody force a sheet read with every request, and
 * Google allows about 60 reads a minute.
 */
export const NOTE_COOKIE = "tasa_w";
const NOTE_MAX_AGE_S = 15;

const secretNow = () => process.env.AUTH_SECRET ?? "";
const signature = (note: string, secret: string) =>
  createHmac("sha256", secret).update(`write-note\n${note}`).digest("base64url");

/** The note with its signature. Empty when there is no note or no signing secret. */
export function sealNote(note: string, secret = secretNow()): string {
  return note && secret ? `${note}.${signature(note, secret)}` : "";
}

/** The note inside a sealed value, if this site signed it. */
export function openNote(sealed: string | undefined, secret = secretNow()): string | undefined {
  if (!sealed || !secret || sealed.length > 200) return undefined;
  const cut = sealed.lastIndexOf(".");
  if (cut < 1) return undefined;
  const note = sealed.slice(0, cut);
  const given = Buffer.from(sealed.slice(cut + 1));
  const wanted = Buffer.from(signature(note, secret));
  return given.length === wanted.length && timingSafeEqual(given, wanted) ? note : undefined;
}

/** The note a request carries, read from its Cookie header. */
export function noteOfRequest(cookieHeader: string | null | undefined): string | undefined {
  for (const part of (cookieHeader ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0 || part.slice(0, eq).trim() !== NOTE_COOKIE) continue;
    try {
      return openNote(decodeURIComponent(part.slice(eq + 1).trim()));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** The Set-Cookie line for a note. Empty when the note cannot be signed. */
export function noteCookie(note: string, secure: boolean): string {
  const sealed = sealNote(note);
  if (!sealed) return "";
  return `${NOTE_COOKIE}=${encodeURIComponent(sealed)}; Path=/; Max-Age=${NOTE_MAX_AGE_S}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
