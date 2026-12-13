import { cookies } from "next/headers";
import { auth } from "@/auth";
import { HttpError } from "./http";
import { serverLimiter, staffLoginConfig, viewerOf, type Viewer } from "./staffLogin";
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

/** How many times a minute one account may change its registration, slot or slip. */
export const WRITES_PER_MINUTE = 10;
const writeLimiter = serverLimiter("student-writes", { max: WRITES_PER_MINUTE, windowMs: 60_000 });

/**
 * For API routes that change a student's registration, slot or slip: the signed-in person,
 * unless that account is sending changes far faster than a person does. Each change reads
 * the sheet, and Google allows about 60 reads a minute for everyone, so one account in a
 * loop could otherwise make the site "busy" for all. Counted per server, in memory.
 */
export async function apiWriter(): Promise<Viewer> {
  const viewer = await apiViewer();
  if (writeLimiter.blocked(viewer.email)) {
    throw new HttpError(429, "slow_down", "You are doing that too often. Please wait a minute, then try again.");
  }
  writeLimiter.count(viewer.email);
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
