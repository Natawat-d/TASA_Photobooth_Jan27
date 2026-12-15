import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { ServiceError, addChoice, addStation, addWalkIn, moveCustomer, progress, register, setPicks, staffReserve, updateStation } from "@/lib/service";
import { DEFAULT_STATIONS, FINISHED, MAX_STATIONS, liveStations } from "@/lib/stations";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { moveInput, picksInput, stationCreateInput, stationPatchInput } from "@/lib/validate";
import { FakeSheets } from "./fakeSheets";

const T0 = new Date("2027-01-20T08:20:00+07:00");
const DAY = "2027-01-20";
const STAFF = "staff@example.com";

let sheet: FakeSheets;

const details = (name: string) => ({
  name,
  student_id: "125841",
  program: "Master's degree",
  photo_email: `${name.toLowerCase()}@personal.example`,
  whatsapp: "+66812345678",
  minimal_frames: 0,
  luxury_frames: 0,
  extra_prints: 0,
  notes: "",
});
const signUp = (name: string) => register(`${name.toLowerCase()}@example.com`, details(name));
/** Someone with a paid slot of their own: nobody who registered online is checked in without one. */
async function paidUp(name: string) {
  const c = await signUp(name);
  const time = `13:${String(sheet.tabs.get(TABS.slots)!.length).padStart(2, "0")}`;
  sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  await staffReserve(c.id, DAY, time, STAFF, true);
  return c;
}
const minutes = (n: number) => vi.setSystemTime(new Date(Date.now() + n * 60_000));

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof ServiceError ? e.code : `other: ${String(e)}`;
  }
  return "no error";
}

const fresh = () => loadSnapshot({ fresh: true });
const stationOf = async (id: string) => (await fresh()).customers.find((c) => c.id === id)!.station;
const liveIds = async () => liveStations((await fresh()).stations).map((s) => s.id);
const liveNames = async () => liveStations((await fresh()).stations).map((s) => s.name);
/** Checks someone in at the desk and sends them on to the first station after it, as staff do. */
async function checkIn(id: string) {
  await progress(id, "arrive", STAFF);
  await moveCustomer(id, "next", STAFF);
}

/** Check in → Gown → Props → Photo → Prints → Check out, as a team might set the day up. */
function sixStations() {
  const rows: [string, string, string][] = [
    ["s-in", "Check in", "checkin"],
    ["s-gown", "Gown", "step"],
    ["s-props", "Props", "choose"],
    ["s-cam", "Photo", "shoot"],
    ["s-print", "Prints", "step"],
    ["s-out", "Check out", "checkout"],
  ];
  rows.forEach(([id, name, kind], i) => sheet.addRow(TABS.stations, [id, name, kind, String(i + 1), "yes", "", ""]));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  sheet = new FakeSheets();
  for (const time of ["08:30", "08:45", "09:00"]) sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  setSheetsApi(sheet);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Stations tab", () => {
  it("is empty on a new sheet, and the booth then runs on the four built-in stations", async () => {
    const snap = await fresh();
    expect(snap.stations).toEqual([]);
    expect(liveStations(snap.stations)).toEqual(DEFAULT_STATIONS);
  });

  it("reads the stations in the sheet, removed ones included", async () => {
    sixStations();
    sheet.addRow(TABS.stations, ["s-old", "Old desk", "step", "9", "no", "", ""]);
    const snap = await fresh();
    expect(snap.stations.map((s) => [s.id, s.kind, s.sort, s.active])).toEqual([
      ["s-in", "checkin", 1, true],
      ["s-gown", "step", 2, true],
      ["s-props", "choose", 3, true],
      ["s-cam", "shoot", 4, true],
      ["s-print", "step", 5, true],
      ["s-out", "checkout", 6, true],
      ["s-old", "step", 9, false],
    ]);
    expect(await liveIds()).toEqual(["s-in", "s-gown", "s-props", "s-cam", "s-print", "s-out"]);
  });

  it("copes with lines a person typed: no id is skipped, an unknown kind is a plain step, a blank is switched on", async () => {
    sixStations();
    sheet.addRow(TABS.stations, ["", "No id", "step", "2.5", "yes"]);
    sheet.addRow(TABS.stations, ["s-mine", "Make-up", "Beauty", "2.5"]);
    sheet.addRow(TABS.stations, ["s-gown", "Gown again", "step", "8", "yes"]); // same id twice: the first one counts
    expect(await liveNames()).toEqual(["Check in", "Gown", "Make-up", "Props", "Photo", "Prints", "Check out"]);
    const mine = (await fresh()).stations.find((s) => s.id === "s-mine")!;
    expect(mine).toMatchObject({ kind: "step", active: true, sort: 2.5 });
  });

  it("puts a line without a sort number at the end, in the order it was typed", async () => {
    sixStations();
    sheet.addRow(TABS.stations, ["s-a", "After one", "step", "", "yes"]);
    sheet.addRow(TABS.stations, ["s-b", "After two", "step", "soon", "yes"]);
    expect((await liveNames()).slice(-3)).toEqual(["Check out", "After one", "After two"]);
  });
});

describe("where a customer is noted to be", () => {
  beforeEach(sixStations);

  it("is the check-in desk once they check in, until staff send them on", async () => {
    const ann = await paidUp("Ann");
    expect(await stationOf(ann.id)).toBe("");
    await progress(ann.id, "arrive", STAFF);
    expect(await stationOf(ann.id)).toBe("s-in");
    const c = (await fresh()).customers.find((x) => x.id === ann.id)!;
    expect(c.station_at.slice(0, 16)).toBe("2027-01-20T08:20");
  });

  it("moves on one station at a time, and back", async () => {
    const ann = await paidUp("Ann");
    await checkIn(ann.id);
    minutes(3);
    const moved = await moveCustomer(ann.id, "next", STAFF);
    expect(moved.station).toBe("s-props");
    expect(moved.station_at.slice(0, 16)).toBe("2027-01-20T08:23");
    await moveCustomer(ann.id, "next", STAFF);
    expect(await stationOf(ann.id)).toBe("s-cam");
    await moveCustomer(ann.id, "back", STAFF);
    expect(await stationOf(ann.id)).toBe("s-props");
  });

  it("refuses a move there is none of, and changes nothing", async () => {
    const ann = await paidUp("Ann");
    expect(await codeOf(moveCustomer(ann.id, "next", STAFF))).toBe("no_move"); // not checked in
    await progress(ann.id, "arrive", STAFF);
    expect(await codeOf(moveCustomer(ann.id, "back", STAFF))).toBe("no_move"); // undo the check-in instead
    await moveCustomer(ann.id, "next", STAFF);
    await moveCustomer(ann.id, "next", STAFF);
    await moveCustomer(ann.id, "next", STAFF);
    expect(await codeOf(moveCustomer(ann.id, "next", STAFF))).toBe("no_move"); // at the camera: start the shoot
    expect(await stationOf(ann.id)).toBe("s-cam");
    expect(await codeOf(moveCustomer("C-nobody", "next", STAFF))).toBe("not_found");
  });

  it("refuses a move pressed on a screen that still shows the station they have left", async () => {
    const ann = await paidUp("Ann");
    await checkIn(ann.id); // at Gown
    await moveCustomer(ann.id, "next", STAFF, "s-gown"); // one phone sends them on to Props
    expect(await codeOf(moveCustomer(ann.id, "next", STAFF, "s-gown"))).toBe("moved"); // a second phone, not updated yet
    expect(await stationOf(ann.id)).toBe("s-props");
    expect(await codeOf(moveCustomer(ann.id, "back", STAFF, "s-gown"))).toBe("moved");
    expect(await stationOf(ann.id)).toBe("s-props");
    await moveCustomer(ann.id, "next", STAFF, "s-props"); // the screen that is up to date still works
    expect(await stationOf(ann.id)).toBe("s-cam");
  });

  it("does not send someone past check-out from a screen that still shows them before the camera", async () => {
    const ann = await paidUp("Ann");
    await checkIn(ann.id);
    await moveCustomer(ann.id, "next", STAFF, "s-gown");
    await progress(ann.id, "start", STAFF);
    await progress(ann.id, "done", STAFF); // now at Prints
    await moveCustomer(ann.id, "next", STAFF, "s-print"); // now at Check out
    expect(await codeOf(moveCustomer(ann.id, "next", STAFF, "s-props"))).toBe("moved"); // the old screen's "Next"
    expect(await stationOf(ann.id)).toBe("s-out");
  });

  it("takes Finished as the place a button was on, like any station", async () => {
    const ann = await paidUp("Ann");
    await progress(ann.id, "done", STAFF);
    await moveCustomer(ann.id, "next", STAFF, "s-print");
    await moveCustomer(ann.id, "next", STAFF, "s-out");
    expect(await stationOf(ann.id)).toBe(FINISHED);
    expect(await codeOf(moveCustomer(ann.id, "back", STAFF, "s-out"))).toBe("moved");
    await moveCustomer(ann.id, "back", STAFF, FINISHED);
    expect(await stationOf(ann.id)).toBe("s-out");
  });

  it("is the camera when their shoot starts, wherever they were waiting", async () => {
    const ann = await paidUp("Ann");
    await progress(ann.id, "arrive", STAFF);
    await progress(ann.id, "start", STAFF);
    expect(await stationOf(ann.id)).toBe("s-cam");
    const ben = await paidUp("Ben");
    await progress(ben.id, "start", STAFF); // straight to the camera, no check-in pressed
    expect(await stationOf(ben.id)).toBe("s-cam");
  });

  it("is the station after the camera when the shoot is done, and finished after the last one", async () => {
    const ann = await paidUp("Ann");
    await progress(ann.id, "arrive", STAFF);
    await progress(ann.id, "start", STAFF);
    await progress(ann.id, "done", STAFF);
    expect(await stationOf(ann.id)).toBe("s-print");
    await moveCustomer(ann.id, "next", STAFF);
    expect(await stationOf(ann.id)).toBe("s-out");
    await moveCustomer(ann.id, "next", STAFF);
    expect(await stationOf(ann.id)).toBe(FINISHED);
    expect(await codeOf(moveCustomer(ann.id, "next", STAFF))).toBe("no_move");
    await moveCustomer(ann.id, "back", STAFF); // sent on by mistake
    expect(await stationOf(ann.id)).toBe("s-out");
  });

  it("goes back to the camera when Done or Start is undone, and is cleared when the check-in is undone", async () => {
    const ann = await paidUp("Ann");
    await progress(ann.id, "arrive", STAFF);
    await moveCustomer(ann.id, "next", STAFF);
    await progress(ann.id, "start", STAFF);
    await progress(ann.id, "done", STAFF);
    await moveCustomer(ann.id, "next", STAFF);
    expect(await stationOf(ann.id)).toBe("s-out");

    await progress(ann.id, "undo", STAFF); // not done after all
    expect(await stationOf(ann.id)).toBe("s-cam");
    await progress(ann.id, "undo", STAFF); // not started after all: waiting at the camera
    expect(await stationOf(ann.id)).toBe("s-cam");
    await progress(ann.id, "undo", STAFF); // not here after all
    expect(await stationOf(ann.id)).toBe("");
  });

  it("leaves someone where they are when Arrived is pressed a second time", async () => {
    const ann = await paidUp("Ann");
    await checkIn(ann.id);
    await moveCustomer(ann.id, "next", STAFF);
    await progress(ann.id, "arrive", STAFF);
    expect(await stationOf(ann.id)).toBe("s-props");
  });

  it("starts a second visit from the top: a station left from before does not carry over", async () => {
    const ann = await paidUp("Ann");
    await progress(ann.id, "arrive", STAFF);
    await moveCustomer(ann.id, "next", STAFF);
    await moveCustomer(ann.id, "next", STAFF);
    await progress(ann.id, "undo", STAFF);
    await progress(ann.id, "arrive", STAFF);
    expect(await stationOf(ann.id)).toBe("s-in");
  });

  it("costs one read of the sheet and one write to move someone", async () => {
    const ann = await paidUp("Ann");
    await checkIn(ann.id);
    const reads = sheet.reads;
    const writes = sheet.writes;
    await moveCustomer(ann.id, "next", STAFF);
    expect(sheet.reads - reads).toBe(1);
    expect(sheet.writes - writes).toBe(1);
    // and the next page is drawn from memory
    expect((await loadSnapshot()).customers.find((c) => c.id === ann.id)!.station).toBe("s-props");
    expect(sheet.reads - reads).toBe(1);
  });

  it("works with the built-in stations when the team has set none up", async () => {
    sheet.tabs.set(TABS.stations, [sheet.tabs.get(TABS.stations)![0]]);
    const walk = await addWalkIn({ ...details("Walk"), email: "" }, STAFF);
    await progress(walk.id, "arrive", STAFF);
    expect(await stationOf(walk.id)).toBe("ST-checkin");
    await moveCustomer(walk.id, "next", STAFF);
    expect(await stationOf(walk.id)).toBe("ST-choose");
    await moveCustomer(walk.id, "next", STAFF);
    expect(await stationOf(walk.id)).toBe("ST-shoot");
    await progress(walk.id, "done", STAFF);
    expect(await stationOf(walk.id)).toBe("ST-checkout");
    expect(sheet.tabs.get(TABS.stations)!.length).toBe(1); // moving people writes no stations
  });
});

describe("saving props and pose at the station", () => {
  beforeEach(sixStations);

  it("sends them on to the next station when staff ask for that, in the same write", async () => {
    const hat = await addChoice({ kind: "prop", name: "Hat" }, STAFF);
    const ann = await paidUp("Ann");
    await checkIn(ann.id);
    await moveCustomer(ann.id, "next", STAFF); // at Props
    const writes = sheet.writes;
    const saved = await setPicks(ann.id, [hat.id], { self: false, advance: true });
    expect(saved.station).toBe("s-cam");
    expect(saved.picks).toBe(hat.id);
    expect(sheet.writes - writes).toBe(1);
  });

  it("only saves when staff did not ask to send them on", async () => {
    const hat = await addChoice({ kind: "prop", name: "Hat" }, STAFF);
    const ann = await paidUp("Ann");
    await checkIn(ann.id);
    await moveCustomer(ann.id, "next", STAFF);
    await setPicks(ann.id, [hat.id], { self: false });
    expect(await stationOf(ann.id)).toBe("s-props");
  });

  it("moves nobody who is not at the props station", async () => {
    const hat = await addChoice({ kind: "prop", name: "Hat" }, STAFF);
    const ann = await paidUp("Ann");
    await checkIn(ann.id); // at Gown
    await setPicks(ann.id, [hat.id], { self: false, advance: true });
    expect(await stationOf(ann.id)).toBe("s-gown");
    const ben = await paidUp("Ben"); // not here yet
    await setPicks(ben.id, [hat.id], { self: false, advance: true });
    expect(await stationOf(ben.id)).toBe("");
  });

  it("never moves a customer who chose on their own phone", async () => {
    const hat = await addChoice({ kind: "prop", name: "Hat" }, STAFF);
    const ann = await signUp("Ann");
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    await checkIn(ann.id);
    await moveCustomer(ann.id, "next", STAFF);
    await setPicks(ann.id, [hat.id], { self: true, advance: true });
    expect(await stationOf(ann.id)).toBe("s-props");
  });
});

describe("editing the stations", () => {
  it("writes the four built-in stations into the sheet the first time, then adds the new one where asked", async () => {
    const gown = await addStation({ name: " Gown fitting ", after: "ST-checkin" }, STAFF);
    expect(gown).toMatchObject({ name: "Gown fitting", kind: "step", active: true });
    expect(gown.id).toMatch(/^ST-[0-9a-f]{10}$/);
    expect(await liveNames()).toEqual(["Check in", "Gown fitting", "Props & pose", "Photo", "Check out"]);
    const rows = sheet.tabs.get(TABS.stations)!;
    expect(rows.length).toBe(1 + 4 + 1);
    expect(rows.slice(1, 5).map((r) => r[0])).toEqual(["ST-checkin", "ST-choose", "ST-shoot", "ST-checkout"]);
  });

  it("adds at the end when no place is given, and after any station that is", async () => {
    await addStation({ name: "Goodbye gift" }, STAFF);
    await addStation({ name: "Prints", after: "ST-shoot" }, STAFF);
    expect(await liveNames()).toEqual(["Check in", "Props & pose", "Photo", "Prints", "Check out", "Goodbye gift"]);
    expect(sheet.tabs.get(TABS.stations)!.length).toBe(1 + 4 + 2); // the built-in ones are written once
  });

  it("shows the new station from memory, without reading the sheet again", async () => {
    await addStation({ name: "Prints" }, STAFF);
    const reads = sheet.reads;
    await addStation({ name: "Gift" }, STAFF);
    expect(liveStations((await loadSnapshot()).stations).map((s) => s.name)).toContain("Gift");
    expect(sheet.reads - reads).toBe(1); // the one fresh read the change itself makes
  });

  it("renames any station, the built-in ones too", async () => {
    await updateStation("ST-choose", { name: "Pick your props" }, STAFF);
    await updateStation("ST-checkin", { name: "Welcome desk" }, STAFF);
    expect(await liveNames()).toEqual(["Welcome desk", "Pick your props", "Photo", "Check out"]);
  });

  it("refuses a name that is empty, too long, or already in use", async () => {
    await addStation({ name: "Prints" }, STAFF);
    expect(await codeOf(addStation({ name: "   " }, STAFF))).toBe("invalid");
    expect(await codeOf(addStation({ name: "x".repeat(31) }, STAFF))).toBe("invalid");
    expect(await codeOf(addStation({ name: "prints" }, STAFF))).toBe("exists");
    expect(await codeOf(updateStation("ST-choose", { name: "PHOTO" }, STAFF))).toBe("exists");
    expect(await codeOf(updateStation("ST-choose", { name: "" }, STAFF))).toBe("invalid");
    // its own name in another case is a rename, not a clash
    await updateStation("ST-choose", { name: "PROPS & POSE" }, STAFF);
    expect(await liveNames()).toContain("PROPS & POSE");
  });

  it("moves a station up and down, one write each", async () => {
    await addStation({ name: "Prints", after: "ST-shoot" }, STAFF);
    const writes = sheet.writes;
    await updateStation("ST-choose", { move: "down" }, STAFF);
    expect(sheet.writes - writes).toBe(1);
    expect(await liveNames()).toEqual(["Check in", "Photo", "Props & pose", "Prints", "Check out"]);
    await updateStation("ST-checkout", { move: "up" }, STAFF);
    expect(await liveNames()).toEqual(["Check in", "Photo", "Props & pose", "Check out", "Prints"]);
  });

  it("keeps check-in first: it does not move, and nothing moves above it", async () => {
    expect(await codeOf(updateStation("ST-checkin", { move: "down" }, STAFF))).toBe("no_move");
    expect(await codeOf(updateStation("ST-choose", { move: "up" }, STAFF))).toBe("no_move");
    expect(await codeOf(updateStation("ST-checkout", { move: "down" }, STAFF))).toBe("no_move");
    expect(await liveNames()).toEqual(["Check in", "Props & pose", "Photo", "Check out"]);
  });

  it("removes a station and brings it back in its old place", async () => {
    const gown = await addStation({ name: "Gown", after: "ST-checkin" }, STAFF);
    await updateStation(gown.id, { active: false }, STAFF);
    await updateStation("ST-checkout", { active: false }, STAFF);
    expect(await liveNames()).toEqual(["Check in", "Props & pose", "Photo"]);
    // still in the sheet
    expect((await fresh()).stations.find((s) => s.id === gown.id)).toMatchObject({ active: false, name: "Gown" });
    await updateStation(gown.id, { active: true }, STAFF);
    expect(await liveNames()).toEqual(["Check in", "Gown", "Props & pose", "Photo"]);
  });

  it("will not remove the check-in desk or the camera", async () => {
    expect(await codeOf(updateStation("ST-checkin", { active: false }, STAFF))).toBe("required");
    expect(await codeOf(updateStation("ST-shoot", { active: false }, STAFF))).toBe("required");
    expect(await liveNames()).toEqual(["Check in", "Props & pose", "Photo", "Check out"]);
    expect(sheet.tabs.get(TABS.stations)!.length).toBe(1); // refused before anything was written
  });

  it("will not remove a station while someone is at it today", async () => {
    const ann = await paidUp("Ann");
    await checkIn(ann.id); // at Props & pose
    expect(await codeOf(updateStation("ST-choose", { active: false }, STAFF))).toBe("in_use");
    await moveCustomer(ann.id, "next", STAFF);
    await updateStation("ST-choose", { active: false }, STAFF);
    expect(await liveNames()).toEqual(["Check in", "Photo", "Check out"]);
  });

  it("is not held up by someone left at a station on an earlier day", async () => {
    const ann = await paidUp("Ann");
    await progress(ann.id, "arrive", STAFF);
    vi.setSystemTime(new Date("2027-01-21T08:20:00+07:00"));
    await updateStation("ST-choose", { active: false }, STAFF);
    expect(await liveNames()).toEqual(["Check in", "Photo", "Check out"]);
  });

  it(`stops at ${MAX_STATIONS} stations, counting only the ones in use`, async () => {
    for (let i = 5; i <= MAX_STATIONS; i++) await addStation({ name: `Step ${i}` }, STAFF);
    expect((await liveIds()).length).toBe(MAX_STATIONS);
    expect(await codeOf(addStation({ name: "One too many" }, STAFF))).toBe("too_many");
    const last = (await liveIds()).at(-1)!;
    await updateStation(last, { active: false }, STAFF);
    const extra = await addStation({ name: "Fits now" }, STAFF);
    expect(await codeOf(updateStation(last, { active: true }, STAFF))).toBe("too_many");
    expect(await liveIds()).toContain(extra.id);
  });

  it("says so when the station is not in the sheet", async () => {
    expect(await codeOf(updateStation("ST-nope", { name: "X" }, STAFF))).toBe("not_found");
  });

  it("keeps people where they are when a station is renamed or moved", async () => {
    const ann = await paidUp("Ann");
    await checkIn(ann.id);
    await updateStation("ST-choose", { name: "Props table" }, STAFF);
    await addStation({ name: "Gown", after: "ST-checkin" }, STAFF);
    expect(await stationOf(ann.id)).toBe("ST-choose");
  });
});

describe("what the station forms accept", () => {
  it("takes next or back for a move, and nothing else", () => {
    expect(moveInput.parse({ to: "next", from: "s-gown" })).toEqual({ to: "next", from: "s-gown" });
    expect(moveInput.parse({ to: "back", from: "finished" })).toEqual({ to: "back", from: "finished" });
    expect(moveInput.safeParse({ to: "finished", from: "s-out" }).success).toBe(false);
    expect(moveInput.safeParse({ to: "s-cam", from: "s-gown" }).success).toBe(false); // no jumping to a station by name
  });

  it("needs a move to say which station its button was on", () => {
    expect(moveInput.safeParse({ to: "next" }).success).toBe(false);
    expect(moveInput.safeParse({ to: "next", from: "  " }).success).toBe(false);
    expect(moveInput.safeParse({ to: "next", from: "x".repeat(81) }).success).toBe(false);
  });

  it("takes a yes or no for sending someone on with their props, and leaves it off when not said", () => {
    expect(picksInput.parse({ picks: [], advance: true })).toEqual({ picks: [], advance: true });
    expect(picksInput.parse({ picks: ["K-1"] })).toEqual({ picks: ["K-1"] });
    expect(picksInput.safeParse({ picks: [], advance: "yes" }).success).toBe(false);
  });

  it("needs a name for a new station, and may say which station it follows", () => {
    expect(stationCreateInput.parse({ name: " Gown " })).toEqual({ name: "Gown" });
    expect(stationCreateInput.parse({ name: "Gown", after: "ST-checkin" })).toEqual({ name: "Gown", after: "ST-checkin" });
    expect(stationCreateInput.safeParse({ name: "  " }).success).toBe(false);
    expect(stationCreateInput.safeParse({ name: "x".repeat(31) }).success).toBe(false);
    expect(stationCreateInput.safeParse({ name: "Gown", kind: "shoot" })).toMatchObject({ success: true, data: { name: "Gown" } }); // a second camera cannot be asked for
  });

  it("takes exactly one change to a station at a time", () => {
    expect(stationPatchInput.parse({ name: " Prints " })).toEqual({ name: "Prints" });
    expect(stationPatchInput.parse({ active: false })).toEqual({ active: false });
    expect(stationPatchInput.parse({ move: "up" })).toEqual({ move: "up" });
    expect(stationPatchInput.safeParse({}).success).toBe(false);
    expect(stationPatchInput.safeParse({ move: "top" }).success).toBe(false);
    expect(stationPatchInput.safeParse({ name: "" }).success).toBe(false);
    expect(stationPatchInput.safeParse({ name: "Prints", active: false }).success).toBe(false);
  });
});
