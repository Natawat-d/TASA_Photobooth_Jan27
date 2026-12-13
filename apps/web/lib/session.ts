import { cookies } from "next/headers";
import { auth } from "@/auth";
import { HttpError } from "./http";
import { staffLoginConfig, viewerOf, type Viewer } from "./staffLogin";
import { loadSnapshot, type Snapshot } from "./store";
import { NOTE_COOKIE, openNote } from "./writeNote";

export type { Viewer };

/** Who is signed in, from the session cookie. Null when nobody is. */
export async function getViewer(): Promise<Viewer | null> {
  return viewerOf(await auth(), staffLoginConfig());
}

/**
 * Staff are the Google accounts listed in the sheet's Staff tab, and anyone signed in with
 * the shared staff username and password. Checked on the server every time.
 */
export async function isStaff(viewer: Viewer): Promise<boolean> {
  if (viewer.staffLogin) return true;
  const snap = await loadSnapshot();
  return snap.staff.has(viewer.email);
}

/**
 * The sheet as a page should show it: with whatever this browser wrote a moment ago, even
 * when another server took that write (see writeNote.ts). API routes get the same from `route`.
 */
export async function pageSnapshot(): Promise<Snapshot> {
  let note: string | undefined;
  try {
    note = openNote((await cookies()).get(NOTE_COOKIE)?.value);
  } catch {
    // Not answering a request (a script or a test): there is no browser, so no note.
  }
  return loadSnapshot({ after: note });
}

/** For API routes that act for a person with a booking: the signed-in person, or a 401. */
export async function apiViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new HttpError(401, "signed_out", "Please sign in first.");
  if (viewer.staffLogin) {
    throw new HttpError(403, "staff_login", "This sign-in is for the staff console only. To make a booking, sign out and sign in with Google.");
  }
  return viewer;
}

/** For staff API routes: the signed-in staff member, or a 401 / 403. */
export async function apiStaff(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new HttpError(401, "signed_out", "Please sign in first.");
  if (!(await isStaff(viewer))) {
    throw new HttpError(403, "not_staff", "This page is for TASA staff only.");
  }
  return viewer;
}

/** The site's own address, for links in emails. */
export function baseUrl(request: Request): string {
  const fixed = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  return fixed || new URL(request.url).origin;
}
