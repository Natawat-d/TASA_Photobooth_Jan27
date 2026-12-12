import { googleFetch } from "./google";

export type Folder = { id: string; name: string; link: string };

/**
 * The folder whose name best matches a customer's name.
 * Exact match, then folder name contains the customer's name, then the customer's name
 * contains the folder name, then shared words.
 */
export function matchFolder(customerName: string, folders: Folder[]): Folder | null {
  const q = customerName.trim().toLowerCase();
  if (q.length < 2) return null;
  const words = new Set(q.split(/\s+/).filter(Boolean));

  let best: { score: number; folder: Folder } | null = null;
  for (const folder of folders) {
    const name = folder.name.trim().toLowerCase();
    if (!name) continue;
    let score = 0;
    if (name === q) score = 100;
    else if (name.includes(q)) score = 80;
    else if (q.includes(name)) score = 70;
    else {
      const shared = name.split(/\s+/).filter((w) => words.has(w)).length;
      if (shared > 0) score = 40 + shared;
    }
    if (score > 0 && (!best || score > best.score)) best = { score, folder };
  }
  return best?.folder ?? null;
}

const CACHE_MS = 30_000;
let cache: { parentId: string; folders: Folder[]; at: number } | null = null;

async function listFolders(parentId: string, fresh: boolean): Promise<Folder[]> {
  if (!fresh && cache && cache.parentId === parentId && Date.now() - cache.at < CACHE_MS) return cache.folders;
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
  cache = { parentId, folders, at: Date.now() };
  return folders;
}

/** Looks under the photos folder for the sub-folder that belongs to this customer. */
export async function findCustomerFolder(parentId: string, customerName: string, fresh = false): Promise<Folder | null> {
  if (!parentId.trim()) return null;
  return matchFolder(customerName, await listFolders(parentId.trim(), fresh));
}
