import { auth } from "@/auth";
import { HttpError } from "./http";
import { loadSnapshot } from "./store";

export type Viewer = { email: string; name: string };

/** Who is signed in, from the session cookie. Null when nobody is. */
export async function getViewer(): Promise<Viewer | null> {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return null;
  return { email, name: session?.user?.name ?? "" };
}

/** Staff are the emails listed in the sheet's Staff tab. Checked on the server every time. */
export async function isStaff(email: string): Promise<boolean> {
  const snap = await loadSnapshot();
  return snap.staff.has(email.trim().toLowerCase());
}

/** For API routes: the signed-in person, or a 401. */
export async function apiViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new HttpError(401, "signed_out", "Please sign in first.");
  return viewer;
}

/** For staff API routes: the signed-in staff member, or a 401 / 403. */
export async function apiStaff(): Promise<Viewer> {
  const viewer = await apiViewer();
  if (!(await isStaff(viewer.email))) {
    throw new HttpError(403, "not_staff", "This page is for TASA staff only.");
  }
  return viewer;
}

/** The site's own address, for links in emails. */
export function baseUrl(request: Request): string {
  const fixed = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  return fixed || new URL(request.url).origin;
}
