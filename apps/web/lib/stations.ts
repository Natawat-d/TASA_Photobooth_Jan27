// The stations of the booth day and the queue numbers handed out at check-in. Pure.
//
// The team decides the stations: they add, rename, reorder and remove them on the Stations
// page. What the site knows about a customer is their status (confirmed, arrived, shooting,
// done) and the station staff last moved them to. `placeOf` puts the two together so that a
// person is never shown somewhere their status says they cannot be.

import type { Place, QueueEntry, Station, StationKind, Status } from "./types";

/** Stored on a customer who has been sent on from the last station. */
export const FINISHED = "finished";
export const FINISHED_PLACE: Place = { id: FINISHED, kind: "finished", name: "Finished" };

/** How many stations the team may have switched on at once. */
export const MAX_STATIONS = 12;
export const MAX_STATION_NAME = 30;

const builtIn = (id: string, name: string, kind: StationKind, sort: number): Station => ({
  row: 0,
  id,
  name,
  kind,
  sort,
  active: true,
  created_at: "",
  updated_at: "",
  product: "",
});

/** The stations a new sheet starts with, and the ones used until the team sets up their own. */
export const DEFAULT_STATIONS: Station[] = [
  builtIn("ST-checkin", "Check in", "checkin", 1),
  builtIn("ST-choose", "Props & pose", "choose", 2),
  builtIn("ST-shoot", "Photo", "shoot", 3),
  builtIn("ST-checkout", "Check out", "checkout", 4),
];

export const KIND_LABEL: Record<StationKind, string> = {
  checkin: "Check-in desk",
  choose: "Props & pose",
  shoot: "Camera",
  checkout: "Check-out",
  step: "Extra step",
};

/** The kinds there can be only one of. A second one typed into the sheet is ignored. */
const ONE_OF: StationKind[] = ["checkin", "choose", "shoot", "checkout"];
/** The kinds the booth cannot run without: they are there even when their row is off or gone. */
const REQUIRED: StationKind[] = ["checkin", "shoot"];

const inOrder = (a: Station, b: Station) => a.sort - b.sort || a.row - b.row;

/**
 * The stations in use, in order. Check-in is always first; there is always a camera. With an
 * empty tab these are the four built-in ones.
 */
export function liveStations(all: Station[]): Station[] {
  if (all.length === 0) return DEFAULT_STATIONS;
  const sorted = [...all].sort(inOrder);
  const live: Station[] = sorted.filter((s) => s.active && s.kind === "step");
  for (const kind of ONE_OF) {
    // The outdoor session may have a camera of its own, besides the main one.
    const rows = sorted.filter((s) => s.kind === kind && !(kind === "shoot" && s.product === "outdoor"));
    const chosen =
      rows.find((s) => s.active) ??
      (REQUIRED.includes(kind) ? (rows[0] ?? DEFAULT_STATIONS.find((s) => s.kind === kind)) : undefined);
    if (chosen) live.push(chosen);
  }
  const outdoorCamera = sorted.find((s) => s.kind === "shoot" && s.product === "outdoor" && s.active);
  if (outdoorCamera) live.push(outdoorCamera);
  live.sort(inOrder);
  const checkin = live.findIndex((s) => s.kind === "checkin");
  return [live[checkin], ...live.filter((_, i) => i !== checkin)];
}

/** What the rules below need to know of a station. */
export type Spot = Pick<Station, "id" | "kind" | "name"> & { product?: Station["product"] };

/**
 * The stations one session walks through, in order: the ones for both sessions and the ones
 * for theirs. With an outdoor camera, the outdoor session shoots there and the studio at the
 * main camera; without one, everyone uses the main camera.
 */
export function routeFor<T extends Spot>(live: T[], product: "studio" | "outdoor" = "studio"): T[] {
  const mine = live.filter((s) => !s.product || s.product === product || (s.kind === "checkin"));
  const cameras = mine.filter((s) => s.kind === "shoot");
  if (cameras.length <= 1) return mine;
  const own = cameras.find((s) => s.product === product) ?? cameras[0];
  return mine.filter((s) => s.kind !== "shoot" || s === own);
}

const asPlace = (s: Spot): Place => ({ id: s.id, kind: s.kind, name: s.name });
const shootIndex = (live: Spot[]) => live.findIndex((s) => s.kind === "shoot");

/**
 * Where a customer is on the booth day, or null when they are not coming (no-show, withdrawn).
 *
 *   not checked in  → the check-in desk
 *   checked in      → the station staff moved them to, if it is before or at the camera;
 *                     otherwise the check-in desk, where they check in (Register)
 *   shooting        → the camera
 *   shot            → the station staff moved them to, if it is after the camera; otherwise
 *                     the station right after the camera, or finished when there is none
 */
export function placeOf(c: { status: Status; station: string; product?: "studio" | "outdoor" }, all: Spot[]): Place | null {
  const live = routeFor(all, c.product);
  const cam = shootIndex(live);
  // `liveStations` always has a check-in desk and a camera. Any other list has no answer.
  if (cam < 1) return null;
  const at = live.findIndex((s) => s.id === c.station);
  switch (c.status) {
    case "cancelled":
    case "no_show":
      return null;
    case "arrived":
      return asPlace(live[at >= 0 && at <= cam ? at : 0]);
    case "shooting":
      return asPlace(live[cam]);
    case "done":
      if (c.station === FINISHED) return FINISHED_PLACE;
      if (at > cam) return asPlace(live[at]);
      return cam + 1 < live.length ? asPlace(live[cam + 1]) : FINISHED_PLACE;
    default:
      return asPlace(live[0]);
  }
}

/**
 * The station to note on a customer when staff press "next" or "back", or null when there is
 * no such move. Moving never changes the status, so it stops at the three places where the
 * status changes instead: check-in (undo the check-in), the camera (start, finish or reopen the
 * shoot), and it cannot start before someone has checked in.
 */
export function moveFrom(c: { status: Status; station: string; product?: "studio" | "outdoor" }, to: "next" | "back", all: Spot[]): string | null {
  const live = routeFor(all, c.product);
  const place = placeOf(c, live);
  if (!place) return null;
  const cam = shootIndex(live);
  const at = live.findIndex((s) => s.id === place.id);
  if (c.status === "arrived") {
    if (to === "next") return at < cam ? live[at + 1].id : null;
    return at > 0 ? live[at - 1].id : null;
  }
  if (c.status === "done") {
    const last = live.length - 1;
    if (place.id === FINISHED) return to === "back" && last > cam ? live[last].id : null;
    if (to === "next") return at < last ? live[at + 1].id : FINISHED;
    return at - 1 > cam ? live[at - 1].id : null;
  }
  return null;
}

/** The station someone is at when they check in: the check-in desk (Register). Staff send them on with Next. */
export const checkInStation = (live: Station[]): string => live[0].id;
/** The camera of a session. */
export const shootStation = (all: Station[], product: "studio" | "outdoor" = "studio"): string => {
  const live = routeFor(all, product);
  return live[shootIndex(live)].id;
};
/** Where someone goes when their shoot is done: the station after their camera, or finished. */
export function stationAfterShoot(all: Station[], product: "studio" | "outdoor" = "studio"): string {
  const live = routeFor(all, product);
  const cam = shootIndex(live);
  return cam + 1 < live.length ? live[cam + 1].id : FINISHED;
}

/**
 * The sort value that puts a new station right after the one given, or at the end when that
 * one is last or unknown. Check-in is first whatever its own sort value says.
 */
export function sortAfter(live: Station[], id: string): number {
  const at = live.findIndex((s) => s.id === id);
  const last = live.length - 1;
  if (at < 0 || at === last) return Math.max(...live.map((s) => s.sort)) + 1;
  if (at === 0) return live[1].sort - 1;
  return (live[at].sort + live[at + 1].sort) / 2;
}

/**
 * The sort value that moves a station one place up or down, by changing only that station.
 * Null when it cannot move: check-in stays first, and nothing goes above it or past the end.
 */
export function sortToMove(live: Station[], id: string, to: "up" | "down"): number | null {
  const at = live.findIndex((s) => s.id === id);
  const last = live.length - 1;
  if (at <= 0) return null;
  if (to === "up") {
    if (at === 1) return null;
    return at === 2 ? live[1].sort - 1 : (live[at - 2].sort + live[at - 1].sort) / 2;
  }
  if (at === last) return null;
  return at + 1 === last ? live[last].sort + 1 : (live[at + 1].sort + live[at + 2].sort) / 2;
}

/** The choice ids kept in the sheet as one comma-separated cell. */
export function parsePicks(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of (raw ?? "").split(",")) {
    const id = part.trim();
    if (id) seen.add(id);
  }
  return [...seen];
}

/**
 * A customer's queue number on a day: their place among the people who checked in that day,
 * in the order the Queue tab holds them. Null when they did not check in that day. Someone
 * listed twice keeps their first place and takes up only one number.
 */
export function queueNoOf(queue: QueueEntry[], customerId: string, day: string): number | null {
  if (!day || !customerId) return null;
  const seen = new Set<string>();
  for (const entry of queue) {
    if (entry.day !== day || seen.has(entry.customer_id)) continue;
    seen.add(entry.customer_id);
    if (entry.customer_id === customerId) return seen.size;
  }
  return null;
}

/** "07", "12", "105"; a dash when there is no number. */
export function formatQueueNo(n: number | null | undefined): string {
  return typeof n === "number" && n > 0 ? String(n).padStart(2, "0") : "–";
}

/** The first word of a name, for a screen other people can read. */
export function firstName(name: string): string {
  return ((name ?? "").trim().split(/\s+/)[0] ?? "").slice(0, 14);
}
