import { describe, expect, it } from "vitest";
import { parseSettings } from "@/lib/settings";
import { DEFAULT_STATIONS, FINISHED, firstName, formatQueueNo, liveStations, moveFrom, parsePicks, placeOf, queueNoOf, sortAfter, sortToMove } from "@/lib/stations";
import type { QueueEntry, Station, Status } from "@/lib/types";

const station = (id: string, kind: Station["kind"], name: string, sort: number, over: Partial<Station> = {}): Station => ({
  row: sort + 1,
  id,
  name,
  kind,
  sort,
  active: true,
  created_at: "",
  updated_at: "",
  product: "",
  ...over,
});

// Check in → Gown → Props → Photo → Prints → Check out
const SIX = [
  station("s-in", "checkin", "Check in", 1),
  station("s-gown", "step", "Gown", 2),
  station("s-props", "choose", "Props", 3),
  station("s-cam", "shoot", "Photo", 4),
  station("s-print", "step", "Prints", 5),
  station("s-out", "checkout", "Check out", 6),
];

const at = (status: Status, stationId = "") => ({ status, station: stationId });
const idOf = (place: ReturnType<typeof placeOf>) => place?.id ?? null;

describe("liveStations", () => {
  it("gives the four usual stations when the team has set none up", () => {
    expect(liveStations([]).map((s) => [s.kind, s.name])).toEqual([
      ["checkin", "Check in"],
      ["choose", "Props & pose"],
      ["shoot", "Photo"],
      ["checkout", "Check out"],
    ]);
    expect(liveStations([])).toEqual(DEFAULT_STATIONS);
  });

  it("puts check-in first and the rest in the order the team gave them", () => {
    const mixed = [SIX[3], SIX[5], SIX[0], SIX[2], SIX[1], SIX[4]];
    expect(liveStations(mixed).map((s) => s.id)).toEqual(["s-in", "s-gown", "s-props", "s-cam", "s-print", "s-out"]);
    const first = liveStations([...SIX.slice(1), station("s-in", "checkin", "Welcome desk", 99)]);
    expect(first[0]).toMatchObject({ id: "s-in", name: "Welcome desk" });
  });

  it("leaves out a station that was removed", () => {
    const live = liveStations(SIX.map((s) => (s.id === "s-gown" || s.id === "s-out" ? { ...s, active: false } : s)));
    expect(live.map((s) => s.id)).toEqual(["s-in", "s-props", "s-cam", "s-print"]);
  });

  it("always has a check-in and a photo station, even when their rows are switched off or gone", () => {
    const off = liveStations(SIX.map((s) => (s.kind === "checkin" || s.kind === "shoot" ? { ...s, active: false } : s)));
    expect(off.map((s) => s.id)).toEqual(["s-in", "s-gown", "s-props", "s-cam", "s-print", "s-out"]);
    const gone = liveStations([station("s-a", "step", "Only step", 5)]);
    expect(gone.map((s) => s.kind)).toEqual(["checkin", "shoot", "step"]);
  });

  it("keeps only the first of two check-outs someone typed into the sheet", () => {
    const twice = liveStations([...SIX, station("s-out2", "checkout", "Second till", 7)]);
    expect(twice.map((s) => s.id)).not.toContain("s-out2");
  });
});

describe("placeOf", () => {
  const live = liveStations(SIX);

  it.each(["registered", "slot_held", "slip_submitted", "slip_rejected", "confirmed"] as const)("puts someone who is %s at check-in", (status) => {
    expect(placeOf(at(status), live)).toEqual({ id: "s-in", kind: "checkin", name: "Check in" });
  });

  it("keeps someone who has just checked in at the check-in desk (Register) until staff send them on", () => {
    expect(idOf(placeOf(at("arrived"), live))).toBe("s-in");
    expect(idOf(placeOf(at("arrived", "s-in"), live))).toBe("s-in");
    expect(idOf(placeOf(at("arrived", "s-deleted"), live))).toBe("s-in");
  });

  it("keeps them at the station staff moved them to", () => {
    expect(idOf(placeOf(at("arrived", "s-props"), live))).toBe("s-props");
    expect(idOf(placeOf(at("arrived", "s-cam"), live))).toBe("s-cam");
    expect(idOf(placeOf(at("done", "s-out"), live))).toBe("s-out");
  });

  it("has whoever is shooting at the photo station, whatever was noted", () => {
    expect(placeOf(at("shooting", "s-gown"), live)).toMatchObject({ id: "s-cam", kind: "shoot" });
  });

  it("never shows someone who has not shot yet at a station after the photo, nor the other way round", () => {
    expect(idOf(placeOf(at("arrived", "s-out"), live))).toBe("s-in");
    expect(idOf(placeOf(at("done", "s-props"), live))).toBe("s-print");
    expect(idOf(placeOf(at("done"), live))).toBe("s-print");
  });

  it("counts them finished once staff sent them past the last station", () => {
    expect(placeOf(at("done", FINISHED), live)).toEqual({ id: FINISHED, kind: "finished", name: "Finished" });
    // a finished mark left on someone whose shoot was reopened means nothing
    expect(idOf(placeOf(at("arrived", FINISHED), live))).toBe("s-in");
  });

  it("counts a done person finished at once when the photo is the last station", () => {
    const short = liveStations(SIX.slice(0, 4));
    expect(idOf(placeOf(at("done"), short))).toBe(FINISHED);
  });

  it.each(["no_show", "cancelled"] as const)("gives nobody a station once they are %s", (status) => {
    expect(placeOf(at(status, "s-props"), live)).toBeNull();
  });
});

describe("moveFrom", () => {
  const live = liveStations(SIX);

  it("walks forward one station at a time up to the camera", () => {
    expect(moveFrom(at("arrived"), "next", live)).toBe("s-gown"); // from the desk to the first station
    expect(moveFrom(at("arrived", "s-gown"), "next", live)).toBe("s-props");
    expect(moveFrom(at("arrived", "s-props"), "next", live)).toBe("s-cam");
  });

  it("does not walk past the camera: there the next step is the shoot itself", () => {
    expect(moveFrom(at("arrived", "s-cam"), "next", live)).toBeNull();
    expect(moveFrom(at("shooting", "s-cam"), "next", live)).toBeNull();
    expect(moveFrom(at("shooting", "s-cam"), "back", live)).toBeNull();
  });

  it("walks on after the shoot, and out past the last station", () => {
    expect(moveFrom(at("done"), "next", live)).toBe("s-out");
    expect(moveFrom(at("done", "s-out"), "next", live)).toBe(FINISHED);
    expect(moveFrom(at("done", FINISHED), "next", live)).toBeNull();
  });

  it("steps back one station, but not across the shoot or the check-in", () => {
    expect(moveFrom(at("arrived", "s-cam"), "back", live)).toBe("s-props");
    expect(moveFrom(at("arrived", "s-gown"), "back", live)).toBe("s-in"); // back to the desk
    expect(moveFrom(at("arrived", "s-in"), "back", live)).toBeNull(); // undo the check-in instead
    expect(moveFrom(at("done", "s-out"), "back", live)).toBe("s-print");
    expect(moveFrom(at("done", "s-print"), "back", live)).toBeNull(); // undo "done" instead
    expect(moveFrom(at("done", FINISHED), "back", live)).toBe("s-out");
  });

  it("moves nobody who has not checked in, or is not coming", () => {
    expect(moveFrom(at("confirmed"), "next", live)).toBeNull();
    expect(moveFrom(at("no_show"), "next", live)).toBeNull();
  });
});

describe("with no list of stations to go by", () => {
  // A page that has not loaded its data yet has an empty list: nothing to show, and no crash.
  it.each(["confirmed", "arrived", "shooting", "done"] as const)("puts someone who is %s nowhere, and moves them nowhere", (status) => {
    expect(placeOf(at(status, "s-cam"), [])).toBeNull();
    expect(moveFrom(at(status, "s-cam"), "next", [])).toBeNull();
    expect(moveFrom(at(status, "s-cam"), "back", [])).toBeNull();
  });
});

describe("where a station goes in the order", () => {
  const live = liveStations(SIX);
  const order = (id: string, sort: number) => liveStations(SIX.map((s) => (s.id === id ? { ...s, sort } : s))).map((s) => s.id);

  it("gives a place between two stations, and a place at the end", () => {
    const between = sortAfter(live, "s-props");
    expect(between).toBeGreaterThan(3);
    expect(between).toBeLessThan(4);
    expect(sortAfter(live, "s-out")).toBeGreaterThan(6);
    expect(sortAfter(live, "s-nope")).toBeGreaterThan(6);
  });

  it("moves a station up or down by one, never above check-in", () => {
    expect(order("s-props", sortToMove(live, "s-props", "up")!)).toEqual(["s-in", "s-props", "s-gown", "s-cam", "s-print", "s-out"]);
    expect(order("s-props", sortToMove(live, "s-props", "down")!)).toEqual(["s-in", "s-gown", "s-cam", "s-props", "s-print", "s-out"]);
    expect(order("s-print", sortToMove(live, "s-print", "down")!)).toEqual(["s-in", "s-gown", "s-props", "s-cam", "s-out", "s-print"]);
    expect(sortToMove(live, "s-gown", "up")).toBeNull();
    expect(sortToMove(live, "s-out", "down")).toBeNull();
    expect(sortToMove(live, "s-in", "down")).toBeNull();
  });
});

describe("queue numbers", () => {
  const entry = (row: number, day: string, customer_id: string): QueueEntry => ({ row, day, customer_id });
  const queue = [
    entry(2, "2027-01-20", "c-ann"),
    entry(3, "2027-01-20", "c-ben"),
    entry(4, "2027-01-21", "c-cat"),
    entry(5, "2027-01-20", "c-ann"), // checked in twice on the same day
    entry(6, "2027-01-20", "c-dao"),
  ];

  it("numbers people in the order they checked in on a day, starting again each day", () => {
    expect(queueNoOf(queue, "c-ann", "2027-01-20")).toBe(1);
    expect(queueNoOf(queue, "c-ben", "2027-01-20")).toBe(2);
    expect(queueNoOf(queue, "c-cat", "2027-01-21")).toBe(1);
  });

  it("keeps one number for someone listed twice, and does not skip a number for it", () => {
    expect(queueNoOf(queue, "c-dao", "2027-01-20")).toBe(3);
  });

  it("has no number for someone who did not check in on that day", () => {
    expect(queueNoOf(queue, "c-cat", "2027-01-20")).toBeNull();
    expect(queueNoOf(queue, "c-zed", "2027-01-20")).toBeNull();
    expect(queueNoOf(queue, "c-ann", "")).toBeNull();
  });

  it("writes a number with two digits, and a dash when there is none", () => {
    expect(formatQueueNo(7)).toBe("07");
    expect(formatQueueNo(12)).toBe("12");
    expect(formatQueueNo(105)).toBe("105");
    expect(formatQueueNo(null)).toBe("–");
  });
});

describe("parsePicks", () => {
  it("reads the list kept in the sheet, dropping blanks and repeats", () => {
    expect(parsePicks("K-1, K-2,,K-1 ,K-3")).toEqual(["K-1", "K-2", "K-3"]);
    expect(parsePicks("")).toEqual([]);
    expect(parsePicks("   ")).toEqual([]);
  });
});

describe("firstName", () => {
  it("keeps only the first word of a name, and not too much of it", () => {
    expect(firstName("Ann Lee")).toBe("Ann");
    expect(firstName("  Somchai   Jaidee ")).toBe("Somchai");
    expect(firstName("Maximilianalexander Longname")).toBe("Maximilianalex");
    expect(firstName("")).toBe("");
  });
});

describe("board settings", () => {
  it("has the live board on and names off unless the sheet says otherwise", () => {
    const fallback = parseSettings([]);
    expect(fallback.board_open).toBe(true);
    expect(fallback.board_names).toBe(false);
    const changed = parseSettings([
      { key: "board_open", value: "no" },
      { key: "board_names", value: "yes" },
    ]);
    expect(changed.board_open).toBe(false);
    expect(changed.board_names).toBe(true);
  });
});
