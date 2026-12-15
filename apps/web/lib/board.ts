// Who is at which station on a booth day: the staff board with one column per station, and
// the public board that shows the same day by queue number only. Pure.

import { sessionProduct } from "./products";
import { boothBoard, isLate, type Board } from "./staffList";
import { FINISHED, firstName, formatQueueNo, liveStations } from "./stations";
import type { Snapshot } from "./store";
import { formatDay, nowIso, parseIsoMs, todayBangkok } from "./time";
import type { Settings, StationKind } from "./types";
import { staffCustomer, type StaffCustomer, type StationView } from "./view";

/** The staff board: one column per station in the team's order, then the people who are through. */
export type StationBoard = {
  columns: { station: StationView; people: StaffCustomer[] }[];
  finished: StaffCustomer[];
};

type BoardSettings = Pick<Settings, "shoot_minutes" | "outdoor_shoot_minutes" | "extra_time_minutes" | "late_minutes">;

/** True for a time that can be read and falls on the day. */
const onDay = (iso: string, day: string): boolean => {
  const ms = parseIsoMs(iso);
  return Number.isFinite(ms) && todayBangkok(ms) === day;
};

const at = (id: string) => (c: StaffCustomer) => c.place?.id === id;
/** Since when they have been where they are: the move there, or the end of their shoot. */
const since = (c: StaffCustomer) => c.station_at || c.done_at;

function columns(list: StaffCustomer[], day: string, board: Board, stations: StationView[]): StationBoard {
  // The people at the booth who have not shot yet, in the order they will be called.
  const waiting = board.queue.filter((c) => c.status === "arrived");
  const shooting = board.shooting.map((s) => s.customer);
  // The people whose shoot finished today.
  const through = list.filter((c) => c.status === "done" && onDay(c.done_at, day));
  return {
    columns: stations.map((station) => {
      // At the desk: who has checked in and is still here, then who is booked and not here yet
      // (in slot order, the late ones last).
      if (station.kind === "checkin") return { station, people: [...waiting.filter(at(station.id)), ...board.queue.filter((c) => c.status === "confirmed")] };
      const after = through.filter(at(station.id)).sort((a, b) => since(a).localeCompare(since(b)));
      const before = waiting.filter(at(station.id));
      // At the camera: whoever is in front of it first, then the people waiting for it.
      return { station, people: station.kind === "shoot" ? [...shooting.filter(at(station.id)), ...before, ...after] : [...before, ...after] };
    }),
    finished: through.filter(at(FINISHED)).sort((a, b) => since(b).localeCompare(since(a))),
  };
}

/** The staff board: every customer of a booth day in the column of the station they are at. */
export function stationBoard(list: StaffCustomer[], day: string, nowMs: number, settings: BoardSettings, stations: StationView[]): StationBoard {
  return columns(list, day, boothBoard(list, day, nowMs, settings), stations);
}

/** One person on the public board: their queue number, and a first name only if the team turned names on. */
export type BoardPerson = {
  no: string;
  name: string;
  /** Set only for someone booked for the outdoor session, so the board can say so beside the number. */
  outdoor?: true;
  /** Set only in the camera station's card, for whoever is in front of the camera now. */
  at_camera?: true;
};

/**
 * What the public board shows. Anyone can open it, so it holds nothing that says who a
 * person is beyond a queue number (and a first name, when the team chose to show names).
 */
export type PublicBoard = {
  now: string;
  event_name: string;
  /** False when the team has switched the board off: then every list is empty. */
  open: boolean;
  day: string;
  day_label: string;
  /** Whether the booth runs today; when not, `next_day_label` is the next day it does ("" if none). */
  booth_today: boolean;
  next_day_label: string;
  /** Who is in front of the camera now. */
  shooting: (BoardPerson & { minutes_left: number | null })[];
  /**
   * The people at the booth who have not shot yet, in the order they go in: the ones waiting
   * at the camera first, then the others, each with the station they are at.
   */
  next: (BoardPerson & { station: string; ready: boolean })[];
  /**
   * Every station in order, the check-in desk first, with the people there now. At the camera, whoever is
   * in front of it comes first, marked `at_camera` (they are in `shooting` too), then the
   * people waiting for it.
   */
  stations: { name: string; kind: StationKind; people: BoardPerson[] }[];
  /** The next booked slots nobody has checked in for yet. */
  expected: { time_label: string; name: string }[];
  finished: number;
};

/** How many coming slots the public board lists. */
const EXPECTED_SHOWN = 6;

export function boardView(snap: Snapshot, nowMs: number): PublicBoard {
  const { settings } = snap;
  const day = todayBangkok(nowMs);
  const nextDay = [...new Set(snap.slots.map((s) => s.date))].sort().find((d) => d > day);
  const empty: PublicBoard = {
    now: nowIso(nowMs),
    event_name: settings.event_name,
    open: settings.board_open,
    day,
    day_label: formatDay(day),
    booth_today: false,
    next_day_label: nextDay ? formatDay(nextDay) : "",
    shooting: [],
    next: [],
    stations: [],
    expected: [],
    finished: 0,
  };
  if (!settings.board_open) return empty;

  const live = liveStations(snap.stations);
  const list = snap.customers.map((c) => staffCustomer(snap, c, nowMs, live));
  const board = boothBoard(list, day, nowMs, settings);
  const cols = columns(list, day, board, live);
  const name = (c: StaffCustomer) => (settings.board_names ? firstName(c.name) : "");
  const who = (c: StaffCustomer): BoardPerson => ({
    no: formatQueueNo(c.queue_no),
    name: name(c),
    ...(sessionProduct(c, c.booking) === "outdoor" ? { outdoor: true as const } : {}),
  });
  const waiting = board.queue.filter((c) => c.status === "arrived");
  const atCamera = (c: StaffCustomer) => c.place?.kind === "shoot";
  const [checkin] = cols.columns;
  // On the public board the desk shows who is there now; who is still expected is listed apart.
  const shown = cols.columns.map((col) => (col.station.kind === "checkin" ? { ...col, people: col.people.filter((c) => c.status !== "confirmed") } : col));
  const here = shown.reduce((n, col) => n + col.people.length, 0) + cols.finished.length;

  return {
    ...empty,
    booth_today: snap.slots.some((s) => s.date === day) || here > 0,
    shooting: board.shooting.map(({ customer, minutesLeft }) => ({ ...who(customer), minutes_left: minutesLeft })),
    next: [...waiting.filter(atCamera), ...waiting.filter((c) => !atCamera(c))].map((c) => ({
      ...who(c),
      station: c.place?.name ?? "",
      ready: atCamera(c),
    })),
    stations: shown.map(({ station, people }) => ({
      name: station.name,
      kind: station.kind,
      people: people.map((c) => (c.status === "shooting" ? { ...who(c), at_camera: true as const } : who(c))),
    })),
    // The people already late are left to the staff, who phone them.
    expected: checkin.people
      .filter((c) => c.status === "confirmed" && !isLate(c, nowMs, settings.late_minutes))
      .slice(0, EXPECTED_SHOWN)
      .map((c) => ({ time_label: c.booking?.time_label ?? "", name: name(c) })),
    finished: cols.finished.length,
  };
}
