// Serves the pictures of the props and poses without reading the sheet for each one.
//
// The pictures live in the Choices tab as text. One read fetches them all, and this server
// then keeps them in memory. A request for a choice that is not in the sheet, or has no
// picture, is answered from the remembered copy of the sheet and costs no read: the address
// is open to anyone, and Google allows about 60 reads a minute for the whole site.

import { loadSnapshot, readChoiceImages } from "./store";

type Held = { updated_at: string; bytes: Buffer };
type ImageState = { images: Map<string, Held>; loadedAt: number; loading: Promise<void> | null };

/** After reading the pictures, they are not read again for this long, whatever is asked for. */
const RELOAD_GAP_MS = 3_000;

const KEY = Symbol.for("tasa.photobooth.choiceImages.v1");
const shared = globalThis as { [KEY]?: ImageState };
const state: ImageState = (shared[KEY] ??= { images: new Map(), loadedAt: -Infinity, loading: null });

/** Forgets the pictures held in memory. Used by tests. */
export function resetChoiceImages(): void {
  state.images = new Map();
  state.loadedAt = -Infinity;
  state.loading = null;
}

/** Reads every picture once; requests that arrive while it is under way share it. */
function load(): Promise<void> {
  state.loading ??= readChoiceImages()
    .then((images) => {
      state.images = images;
      state.loadedAt = Date.now();
    })
    .finally(() => {
      state.loading = null;
    });
  return state.loading;
}

/** The JPEG of a choice's picture, or null when the choice is unknown or has none. */
export async function choiceImage(id: string): Promise<Buffer | null> {
  const choice = (await loadSnapshot()).choices.find((c) => c.id === id);
  if (!choice || !choice.bytes) return null;
  const current = () => {
    const held = state.images.get(id);
    return held && held.updated_at === choice.updated_at ? held.bytes : null;
  };
  const hit = current();
  if (hit) return hit;
  // Not held, or the picture was changed since. Read, unless that was done a moment ago.
  if (state.loading || Date.now() - state.loadedAt >= RELOAD_GAP_MS) await load();
  // The sheet may be a few seconds ahead of the remembered copy: then its picture is the one to show.
  return current() ?? state.images.get(id)?.bytes ?? null;
}
