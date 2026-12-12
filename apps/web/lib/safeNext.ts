// Where to send someone after they sign in. The value comes from the page address
// (?callbackUrl=…), so anyone can put anything there and send the link to a student. It must
// never lead off this site, or a link on our own domain could land them on a fake payment page.

const FALLBACK = "/me";

/** A made-up site to resolve the value against. If the result is on any other site, it is refused. */
const ORIGIN = "https://site.invalid";

/**
 * A backslash, a control character or white space. Browsers read "\" as "/" and silently drop
 * tabs and line breaks, so "/\evil.example" and "/<tab>/evil.example" both mean "//evil.example",
 * which is another site.
 */
const UNSAFE = /[\\\u0000-\u001f\u007f\s]/;

/** Starts with one slash, not two, and has none of the characters above. */
const plainPath = (s: string) => s.startsWith("/") && !s.startsWith("//") && !UNSAFE.test(s);

/** The path on this site to go to after signing in, or "/me" when the value is anything else. */
export function safeNext(value: string | undefined | null): string {
  // A repeated ?callbackUrl= arrives as a list, whatever the type says.
  if (typeof value !== "string" || !plainPath(value)) return FALLBACK;
  try {
    // The same rules once more with %xx read as characters. Broken encoding throws.
    if (!plainPath(decodeURIComponent(value))) return FALLBACK;
    const url = new URL(value, ORIGIN);
    if (url.origin !== ORIGIN) return FALLBACK;
    // "/.//evil.example" stays on this site but resolves to the path "//evil.example",
    // which would be another site if we handed it on: check what we are about to return.
    const path = url.pathname + url.search + url.hash;
    return plainPath(path) ? path : FALLBACK;
  } catch {
    return FALLBACK;
  }
}
