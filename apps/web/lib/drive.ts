import { googleFetch } from "./google";
import { formatQueueNo } from "./stations";

/** A customer's photos folder. `day` is set when it sits in a day folder ("15-12-2026"). */
export type Folder = { id: string; name: string; link: string; day?: string };

/**
 * The booth day a folder is named after, as YYYY-MM-DD: "15-12-2026", "5.1.2027",
 * "16_12_2026" (day first) or "2026-12-16". Anything else is not a day folder.
 */
export function dayOfFolderName(name: string): string | null {
  const t = name.trim();
  const dayFirst = t.match(/^(\d{1,2})[-._/ ](\d{1,2})[-._/ ](\d{4})$/);
  const yearFirst = t.match(/^(\d{4})[-._/ ](\d{1,2})[-._/ ](\d{1,2})$/);
  const parts = dayFirst ? { y: dayFirst[3], m: dayFirst[2], d: dayFirst[1] } : yearFirst ? { y: yearFirst[1], m: yearFirst[2], d: yearFirst[3] } : null;
  if (!parts) return null;
  const iso = `${parts.y}-${parts.m.padStart(2, "0")}-${parts.d.padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

/** "05-Arun_Wattana" → "arun wattana": lower case, separators as spaces, numbers on their own left out. */
const plain = (name: string): string =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !/^\d+$/.test(w))
    .join(" ");

/**
 * The folder whose name best matches a customer's name.
 * Exact match, then folder name contains the customer's name, then the customer's name
 * contains the folder name, then shared words. Dashes, dots and underscores count as spaces,
 * and a number in front ("05-") is left out. When `day` (YYYY-MM-DD) is given, a folder in
 * that day's folder wins over one with the same name on another day.
 */
export function matchFolder(customerName: string, folders: Folder[], day = ""): Folder | null {
  const q = plain(customerName);
  if (q.length < 2) return null;
  const words = new Set(q.split(" "));

  let best: { score: number; folder: Folder } | null = null;
  for (const folder of folders) {
    const name = plain(folder.name);
    if (!name) continue;
    let score = 0;
    if (name === q) score = 100;
    else if (name.includes(q)) score = 80;
    else if (q.includes(name)) score = 70;
    else {
      const shared = name.split(" ").filter((w) => words.has(w)).length;
      if (shared > 0) score = 40 + shared;
    }
    if (score > 0 && day && folder.day) score += folder.day === day ? 5 : -5;
    if (score > 0 && (!best || score > best.score)) best = { score, folder };
  }
  return best?.folder ?? null;
}

const CACHE_MS = 30_000;
let cache: { parentId: string; folders: Folder[]; at: number } | null = null;

/** The folders straight inside one folder. */
async function childFolders(parentId: string): Promise<Folder[]> {
  const folders: Folder[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${parentId.replace(/['\\]/g, "")}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "nextPageToken, files(id, name, webViewLink)",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const data = (await googleFetch(`https://www.googleapis.com/drive/v3/files?${params}`)) as {
      nextPageToken?: string;
      files?: { id?: string; name?: string; webViewLink?: string }[];
    };
    for (const f of data.files ?? []) {
      if (!f.id) continue;
      folders.push({ id: f.id, name: f.name ?? "", link: f.webViewLink ?? `https://drive.google.com/drive/folders/${f.id}` });
    }
    pageToken = data.nextPageToken ?? "";
  } while (pageToken);
  return folders;
}

/**
 * Every folder that may be a customer's: the folders in the photos folder, and the folders in
 * each day folder ("15-12-2026") there. Only day folders are opened, so a photos folder with
 * one folder per customer straight inside it costs one request, as before.
 */
async function listFolders(parentId: string, fresh: boolean): Promise<Folder[]> {
  if (!fresh && cache && cache.parentId === parentId && Date.now() - cache.at < CACHE_MS) return cache.folders;
  const top = await childFolders(parentId);
  const days = top.map((f) => ({ folder: f, day: dayOfFolderName(f.name) })).filter((x): x is { folder: Folder; day: string } => x.day !== null);
  const inDays = await Promise.all(days.map(async ({ folder, day }) => (await childFolders(folder.id)).map((f) => ({ ...f, day }))));
  const folders = [...top.filter((f) => !dayOfFolderName(f.name)), ...inDays.flat()];
  cache = { parentId, folders, at: Date.now() };
  return folders;
}

/**
 * Looks under the photos folder for the folder that belongs to this customer. `day`
 * (YYYY-MM-DD), the day they came, picks that day's folder when a name is on two days.
 */
export async function findCustomerFolder(parentId: string, customerName: string, fresh = false, day = ""): Promise<Folder | null> {
  if (!parentId.trim()) return null;
  return matchFolder(customerName, await listFolders(parentId.trim(), fresh), day);
}

// ── making folders ──────────────────────────────────────────────────────────

/** The address of a Drive folder, as the customer opens it. */
export const folderLink = (id: string): string => `https://drive.google.com/drive/folders/${id}`;

/** "2027-01-20" → "20-01-2027": a day folder named the way the team names them. */
export function dayFolderName(day: string): string {
  const [y, m, d] = day.split("-");
  return `${d}-${m}-${y}`;
}

/** "05-Arun Wattana": the queue number of the day, a dash, the name (no slashes). */
export function customerFolderName(queueNo: number, name: string): string {
  const clean = name.replace(/[\\/]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return `${formatQueueNo(queueNo)}-${clean}`;
}

async function createFolder(parentId: string, name: string): Promise<Folder> {
  const made = (await googleFetch("https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name", {
    method: "POST",
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
  })) as { id: string; name?: string };
  return { id: made.id, name: made.name ?? name, link: folderLink(made.id) };
}

/** Anyone with the link can see the folder: the customer opens it from the photo email. */
async function shareByLink(id: string): Promise<void> {
  await googleFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/permissions?supportsAllDrives=true`, {
    method: "POST",
    body: JSON.stringify({ type: "anyone", role: "reader" }),
  });
}

/**
 * The day's folder in the photos folder ("20-01-2027"), made when missing. A day folder written
 * another way, like "20-1-2027", is used. Making the booth days' folders before the first
 * check-in means two check-ins at the same moment cannot each make one.
 */
export async function makeDayFolder(parentId: string, day: string): Promise<{ id: string; name: string }> {
  const there = (await childFolders(parentId)).find((f) => dayOfFolderName(f.name) === day);
  if (there) return { id: there.id, name: there.name };
  const made = await createFolder(parentId, dayFolderName(day));
  cache = null; // the list of folders changed
  return { id: made.id, name: made.name };
}

/**
 * Makes the customer's folder "05-Arun Wattana" in that day's folder ("20-01-2027", made too
 * when missing; a day folder written another way, like "20-1-2027", is used), and shares it by
 * link. A folder of that name already in the day folder is used as it is.
 */
export async function makeCustomerFolder(parentId: string, day: string, queueNo: number, customerName: string): Promise<{ id: string; name: string; link: string }> {
  const dayFolder = await makeDayFolder(parentId, day);
  const name = customerFolderName(queueNo, customerName);
  const there = (await childFolders(dayFolder.id)).find((f) => f.name.trim().toLowerCase() === name.toLowerCase());
  const folder = there ?? (await createFolder(dayFolder.id, name));
  if (!there) await shareByLink(folder.id);
  cache = null; // the list of folders changed
  return { id: folder.id, name, link: folderLink(folder.id) };
}
