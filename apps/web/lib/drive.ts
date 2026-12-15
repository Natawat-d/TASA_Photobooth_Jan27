import { googleFetch } from "./google";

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
