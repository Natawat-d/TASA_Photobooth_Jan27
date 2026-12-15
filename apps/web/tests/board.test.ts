import { describe, expect, it } from "vitest";
import { boardView, stationBoard } from "@/lib/board";
import { parseSettings } from "@/lib/settings";
import type { Snapshot } from "@/lib/store";
import { FINISHED } from "@/lib/stations";
import type { Choice, Claim, Customer, QueueEntry, Slot, Station } from "@/lib/types";
import { passView, staffView } from "@/lib/view";
import { makeClaim, makeCustomer } from "./factories";

const DAY = "2027-01-20";
const NOW = Date.parse("2027-01-20T09:02:00+07:00");
const at = (hhmm: string) => `${DAY}T${hhmm}:00+07:00`;

const choice = (id: string, kind: Choice["kind"], name: string, over: Partial<Choice> = {}): Choice => ({
  row: 2,
  id,
  kind,
  name,
  active: true,
  sort: 1,
  created_at: at("07:00"),
  updated_at: at("07:00"),
  bytes: 1000,
  ...over,
});
const CHOICES = [choice("K-hat", "prop", "Hat", { row: 2 }), choice("K-jump", "pose", "Jump", { row: 3, bytes: 0 }), choice("K-old", "prop", "Old sign", { row: 4, active: false })];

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
// The day as this team set it up: two steps of their own around the four usual stations.
const STATIONS = [
  station("s-in", "checkin", "Check in", 1),
  station("s-gown", "step", "Gown", 2),
  station("s-props", "choose", "Props", 3),
  station("s-cam", "shoot", "Photo", 4),
  station("s-print", "step", "Prints", 5),
  station("s-out", "checkout", "Check out", 6),
  station("s-old", "step", "Old desk", 7, { active: false }),
];

const person = (id: string, name: string, row: number, over: Partial<Customer> = {}) =>
  makeCustomer({ id, row, name, email: `${id}@ait.example`, photo_email: `${id}@mail.example`, student_id: `st${row}999`, whatsapp: `08111100${row}`, pass_code: `PASS-${id}`, ...over });
const booked = (customer: Customer, time: string, row: number, over: Partial<Claim> = {}) =>
  makeClaim({ row, claim_id: `b-${row}`, customer_id: customer.id, customer_name: customer.name, date: DAY, time, status: "confirmed", hold_until: "", ...over });

// A booth day at 9:02.
const ann = person("c-ann", "Ann Lee", 2, { arrived_at: at("08:25"), started_at: at("08:31"), done_at: at("08:42"), photo_email_sent_at: at("08:50"), station: FINISHED, station_at: at("08:51") });
const ben = person("c-ben", "Ben Secretname", 3, { arrived_at: at("08:40"), started_at: at("08:46"), done_at: at("08:58"), station: "s-print", station_at: at("08:58") });
const cat = person("c-cat", "Cat Wong", 4, { arrived_at: at("08:50"), started_at: at("08:59"), picks: "K-hat,K-jump", picked_at: at("08:52"), station: "s-cam", station_at: at("08:59") }); // shooting
const dao = person("c-dao", "Dao Srisai", 5, { arrived_at: at("08:55"), picks: "K-hat", picked_at: at("08:57"), station: "s-cam", station_at: at("08:58") }); // waiting at the camera
const eve = person("c-eve", "Eve Park", 6, { arrived_at: at("09:00"), station: "s-props", station_at: at("09:01") });
const fah = person("c-fah", "Fah Thong", 7); // booked 09:30, not here
const gun = person("c-gun", "Gun Late", 8); // booked 08:45, 17 minutes late
const hom = person("c-hom", "Hom Walkin", 9, { email: "", source: "walk-in", arrived_at: at("09:01"), station: "s-gown", station_at: at("09:01") }); // no slot
const ice = person("c-ice", "Ice Gone", 10, { no_show_at: at("08:50") });
const kit = person("c-kit", "Kit Paid", 11, { arrived_at: at("08:10"), started_at: at("08:15"), done_at: at("08:27"), station: "s-out", station_at: at("08:40") });

const CUSTOMERS = [ann, ben, cat, dao, eve, fah, gun, hom, ice, kit];
const CLAIMS = [
  booked(ann, "08:30", 2),
  booked(ben, "08:45", 3, { time: "08:15" }),
  booked(cat, "09:00", 4),
  booked(dao, "09:15", 5),
  booked(eve, "09:45", 6),
  booked(fah, "09:30", 7),
  booked(gun, "08:45", 8),
  booked(ice, "08:00", 9),
  booked(kit, "08:00", 10, { time: "08:05" }),
];
const queueOf = (...ids: string[]): QueueEntry[] => ids.map((customer_id, i) => ({ row: i + 2, day: DAY, customer_id }));
const QUEUE = queueOf("c-kit", "c-ann", "c-ben", "c-cat", "c-dao", "c-eve", "c-hom");

function snapshot(over: Partial<Snapshot> & { settingRows?: { key: string; value: string }[]; slotList?: Slot[] } = {}): Snapshot {
  const { settingRows, slotList, ...rest } = over;
  return {
    fetchedAt: NOW,
    settings: parseSettings(settingRows ?? []),
    slots: slotList ?? ["08:00", "08:15", "08:30", "08:45", "09:00", "09:15", "09:30", "09:45"].map((time) => ({ date: DAY, time, open: true, product: "studio" as const })).concat([{ date: "2027-01-21", time: "08:30", open: true, product: "studio" as const }]),
    staff: new Set(["staff@example.com"]),
    customers: CUSTOMERS,
    claims: CLAIMS,
    customerCols: new Map(),
    claimCols: new Map(),
    slipCounts: new Map(),
    choices: CHOICES,
    queue: QUEUE,
    queueEnd: QUEUE.length + 1,
    stations: STATIONS,
    ...rest,
  };
}

const first = (c: { name: string }) => c.name.split(" ")[0];

describe("what staff see of each customer", () => {
  const view = staffView(snapshot(), NOW);
  const byId = Object.fromEntries(view.customers.map((c) => [c.id, c]));

  it("carries the queue number of the day they checked in, and none before that", () => {
    expect(byId["c-kit"].queue_no).toBe(1);
    expect(byId["c-hom"].queue_no).toBe(7);
    expect(byId["c-fah"].queue_no).toBeNull();
  });

  it("says which station each person is at", () => {
    expect(Object.fromEntries(view.customers.map((c) => [first(c), c.place?.name ?? null]))).toEqual({
      Ann: "Finished",
      Ben: "Prints",
      Cat: "Photo",
      Dao: "Photo",
      Eve: "Props",
      Fah: "Check in",
      Gun: "Check in",
      Hom: "Gown",
      Ice: null,
      Kit: "Check out",
    });
    expect(byId["c-eve"].place).toEqual({ id: "s-props", kind: "choose", name: "Props" });
    expect(byId["c-ann"].place).toEqual({ id: FINISHED, kind: "finished", name: "Finished" });
  });

  it("lists what they chose, leaving out a choice that is no longer in the sheet", () => {
    expect(byId["c-cat"].pick_ids).toEqual(["K-hat", "K-jump"]);
    const gone = staffView(snapshot({ customers: [person("c-x", "X", 2, { picks: "K-hat,K-deleted" })], claims: [], queue: [] }), NOW);
    expect(gone.customers[0].pick_ids).toEqual(["K-hat"]);
  });

  it("lists every prop and pose for staff, hidden ones too, with the picture's address", () => {
    expect(view.choices.map((c) => [c.id, c.kind, c.active, Boolean(c.image)])).toEqual([
      ["K-hat", "prop", true, true],
      ["K-jump", "pose", true, false],
      ["K-old", "prop", false, true],
    ]);
  });

  it("lists the stations in use in order, and the removed ones apart", () => {
    expect(view.stations).toEqual([
      { id: "s-in", name: "Check in", kind: "checkin", product: "" },
      { id: "s-gown", name: "Gown", kind: "step", product: "" },
      { id: "s-props", name: "Props", kind: "choose", product: "" },
      { id: "s-cam", name: "Photo", kind: "shoot", product: "" },
      { id: "s-print", name: "Prints", kind: "step", product: "" },
      { id: "s-out", name: "Check out", kind: "checkout", product: "" },
    ]);
    expect(view.stations_removed).toEqual([{ id: "s-old", name: "Old desk", kind: "step", product: "" }]);
  });

  it("uses the four built-in stations when the team has set none up", () => {
    const plain = staffView(snapshot({ stations: [], customers: [person("c-x", "X", 2, { arrived_at: at("09:00") })], claims: [], queue: [] }), NOW);
    expect(plain.stations.map((s) => s.name)).toEqual(["Check in", "Props & pose", "Photo", "Check out"]);
    expect(plain.stations_removed).toEqual([]);
    expect(plain.customers[0].place).toEqual({ id: "ST-checkin", kind: "checkin", name: "Check in" }); // checked in: at the desk until sent on
  });
});

describe("the staff board of stations", () => {
  const view = staffView(snapshot(), NOW);
  const board = stationBoard(view.customers, DAY, NOW, view.settings, view.stations);
  const column = (b: typeof board, id: string) => b.columns.find((c) => c.station.id === id)!.people.map(first);

  it("has one column per station in the team's order", () => {
    expect(board.columns.map((c) => c.station.name)).toEqual(["Check in", "Gown", "Props", "Photo", "Prints", "Check out"]);
  });

  it("puts each person of the day in the column of their station", () => {
    expect(column(board, "s-in")).toEqual(["Fah", "Gun"]); // the late one last
    expect(column(board, "s-gown")).toEqual(["Hom"]);
    expect(column(board, "s-props")).toEqual(["Eve"]);
    expect(column(board, "s-cam")).toEqual(["Cat", "Dao"]); // whoever is shooting first, then who waits for the camera
    expect(column(board, "s-print")).toEqual(["Ben"]);
    expect(column(board, "s-out")).toEqual(["Kit"]);
    expect(board.finished.map(first)).toEqual(["Ann"]);
  });

  it("lists the people at a station before the camera in the order they will be called", () => {
    const both = [dao, hom].map((c) => ({ ...c, station: "s-props" }));
    const all = staffView(snapshot({ customers: [...CUSTOMERS.filter((c) => c !== dao && c !== hom), ...both] }), NOW);
    // the walk-in who came at 9:01 stands before the person whose 9:15 slot has not come yet;
    // Eve came at 9:00 for a 9:45 slot, so she is called last
    expect(column(stationBoard(all.customers, DAY, NOW, all.settings, all.stations), "s-props")).toEqual(["Hom", "Dao", "Eve"]);
  });

  it("lists the people at a station after the camera with whoever has waited longest first", () => {
    const zed = person("c-zed", "Zed", 12, { arrived_at: at("08:00"), started_at: at("08:05"), done_at: at("08:20"), station: "s-print", station_at: at("08:20") });
    const all = staffView(snapshot({ customers: [...CUSTOMERS, zed] }), NOW);
    expect(column(stationBoard(all.customers, DAY, NOW, all.settings, all.stations), "s-print")).toEqual(["Zed", "Ben"]);
  });

  it("lists the finished with the latest first", () => {
    const zed = person("c-zed", "Zed", 12, { arrived_at: at("08:00"), started_at: at("08:05"), done_at: at("08:20"), station: FINISHED, station_at: at("08:30") });
    const all = staffView(snapshot({ customers: [...CUSTOMERS, zed] }), NOW);
    expect(stationBoard(all.customers, DAY, NOW, all.settings, all.stations).finished.map(first)).toEqual(["Ann", "Zed"]);
  });

  it("leaves out no-shows, and people booked on another day who are not at the booth", () => {
    const other = person("c-oth", "Other Day", 13);
    const all = staffView(snapshot({ customers: [...CUSTOMERS, other], claims: [...CLAIMS, booked(other, "08:30", 20, { date: "2027-01-21" })] }), NOW);
    const b = stationBoard(all.customers, DAY, NOW, all.settings, all.stations);
    const everyone = [...b.columns.flatMap((c) => c.people), ...b.finished].map((c) => c.id);
    expect(everyone).not.toContain("c-ice");
    expect(everyone).not.toContain("c-oth");
    expect(everyone.length).toBe(9);
  });

  it("shows nobody twice", () => {
    const ids = [...board.columns.flatMap((c) => c.people), ...board.finished].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does not show yesterday's people on today's board", () => {
    const tomorrow = Date.parse("2027-01-21T08:00:00+07:00");
    const next = staffView(snapshot(), tomorrow);
    const b = stationBoard(next.customers, "2027-01-21", tomorrow, next.settings, next.stations);
    expect([...b.columns.flatMap((c) => c.people), ...b.finished]).toEqual([]);
  });

  it("puts someone whose station was removed back where their status says they are", () => {
    const lost = { ...eve, station: "s-old" }; // the desk she was at has been removed
    const all = staffView(snapshot({ customers: [...CUSTOMERS.filter((c) => c !== eve), lost] }), NOW);
    const b = stationBoard(all.customers, DAY, NOW, all.settings, all.stations);
    expect(column(b, "s-gown")).toEqual(["Hom"]);
    expect(column(b, "s-in")[0]).toBe("Eve"); // back at the desk, ahead of the people still expected
  });
});

describe("the public board", () => {
  const board = boardView(snapshot(), NOW);

  it("shows who is shooting with the minutes left, by number only", () => {
    expect(board.shooting).toEqual([{ no: "04", name: "", minutes_left: 7 }]);
  });

  it("shows every station, the check-in desk first, with the numbers of the people there now", () => {
    expect(board.stations).toEqual([
      { name: "Check in", kind: "checkin", people: [] }, // nobody checked in is still at the desk; the ones expected are listed apart
      { name: "Gown", kind: "step", people: [{ no: "07", name: "" }] },
      { name: "Props", kind: "choose", people: [{ no: "06", name: "" }] },
      // whoever is in front of the camera is shown here too, first and marked, then who waits for it
      { name: "Photo", kind: "shoot", people: [{ no: "04", name: "", at_camera: true }, { no: "05", name: "" }] },
      { name: "Prints", kind: "step", people: [{ no: "03", name: "" }] },
      { name: "Check out", kind: "checkout", people: [{ no: "01", name: "" }] },
    ]);
    expect(board.finished).toBe(1);
  });

  it("lists who is next for the photo: the people at the camera first, then the others in the order they will be called", () => {
    expect(board.next).toEqual([
      { no: "05", name: "", station: "Photo", ready: true },
      { no: "07", name: "", station: "Gown", ready: false },
      { no: "06", name: "", station: "Props", ready: false },
    ]);
  });

  it("marks the numbers that are for the outdoor session, so two cameras are not confused", () => {
    // Cat (04, shooting) and Eve (06, at the props table) booked outdoor; the others the studio.
    const claims = CLAIMS.map((c) => (c.customer_id === "c-cat" || c.customer_id === "c-eve" ? { ...c, product: "outdoor" as const } : c));
    const mixed = boardView(snapshot({ claims, slotList: snapshot().slots.flatMap((s) => [s, { ...s, product: "outdoor" as const }]) }), NOW);
    // An outdoor shoot is 20 minutes, so Cat has 17 left where a studio shoot would have 7.
    expect(mixed.shooting).toEqual([{ no: "04", name: "", minutes_left: 17, outdoor: true }]);
    expect(mixed.next).toEqual([
      { no: "05", name: "", station: "Photo", ready: true },
      { no: "07", name: "", station: "Gown", ready: false },
      { no: "06", name: "", station: "Props", ready: false, outdoor: true },
    ]);
    expect(mixed.stations.find((s) => s.name === "Props")?.people).toEqual([{ no: "06", name: "", outdoor: true }]);
    // Nobody is marked on a day with studio bookings only.
    expect(JSON.stringify(board)).not.toContain("outdoor");
  });

  it("lists the next booked slots that have not checked in, by time only, without the late ones", () => {
    expect(board.expected).toEqual([{ time_label: "9:30 AM", name: "" }]);
  });

  it("gives nothing about a person but a number: no name, contact, ID or pass", () => {
    const text = JSON.stringify(board);
    for (const c of CUSTOMERS) {
      for (const secret of [c.name, c.name.split(" ")[0], c.email, c.photo_email, c.student_id, c.whatsapp, c.pass_code, c.id]) {
        if (secret) expect(text).not.toContain(secret);
      }
    }
    expect(text).not.toContain("K-hat");
    expect(text).not.toContain("s-props"); // station ids are for staff
  });

  it("adds first names when the team turns them on, never the rest of the name", () => {
    const named = boardView(snapshot({ settingRows: [{ key: "board_names", value: "yes" }] }), NOW);
    expect(named.shooting[0]).toMatchObject({ no: "04", name: "Cat" });
    expect(named.expected).toEqual([{ time_label: "9:30 AM", name: "Fah" }]);
    expect(named.stations[1].people).toEqual([{ no: "07", name: "Hom" }]);
    const text = JSON.stringify(named);
    for (const surname of ["Secretname", "Wong", "Srisai", "Thong", "Walkin", "Paid"]) expect(text).not.toContain(surname);
  });

  it("says the day and that the booth is on today", () => {
    expect(board).toMatchObject({ open: true, day: DAY, day_label: "Wed 20 Jan", booth_today: true, event_name: "TASA Snap Studio" });
    expect(board.now).toBe("2027-01-20T09:02:00+07:00");
  });

  it("shows nothing at all when the team has switched the board off", () => {
    const off = boardView(snapshot({ settingRows: [{ key: "board_open", value: "no" }] }), NOW);
    expect(off.open).toBe(false);
    expect([off.shooting, off.next, off.expected, off.stations]).toEqual([[], [], [], []]);
    expect(off.finished).toBe(0);
  });

  it("says when the next booth day is on a day without the booth", () => {
    const quiet = Date.parse("2027-01-19T10:00:00+07:00");
    const b = boardView(snapshot({ customers: [], claims: [], queue: [] }), quiet);
    expect(b.booth_today).toBe(false);
    expect(b.next_day_label).toBe("Wed 20 Jan");
    expect(b.stations.map((s) => s.people)).toEqual([[], [], [], [], [], []]);
    const after = boardView(snapshot({ customers: [], claims: [], queue: [] }), Date.parse("2027-01-25T10:00:00+07:00"));
    expect(after.next_day_label).toBe("");
  });

  it("shows a dash for someone at the booth who has no number yet", () => {
    const b = boardView(snapshot({ queue: [] }), NOW);
    expect(b.shooting[0].no).toBe("–");
  });

  it("follows the team's stations: with the built-in four, the board shows all four, check-in first", () => {
    const plain = boardView(snapshot({ stations: [] }), NOW);
    expect(plain.stations.map((s) => s.name)).toEqual(["Check in", "Props & pose", "Photo", "Check out"]);
  });
});

describe("the customer's own pass", () => {
  const NAMES = ["Check in", "Gown", "Props", "Photo", "Prints", "Check out"];

  it("shows their number, the stations of the day and which one they are at", () => {
    const pass = passView(snapshot(), "PASS-c-cat", NOW)!;
    expect(pass).toMatchObject({ queue_no: 4, at: 3, picks: ["K-hat", "K-jump"], picked: true, can_pick: false, board_open: true, photos_sent: false });
    expect(pass.stations.map((s) => s.name)).toEqual(NAMES);
    expect(pass.stations[3]).toEqual({ name: "Photo", kind: "shoot" });
  });

  it("offers the choices that are on show, plus a hidden one they already picked", () => {
    const pass = passView(snapshot(), "PASS-c-eve", NOW)!;
    expect(pass.can_pick).toBe(true);
    expect(pass.picked).toBe(false);
    expect(pass.at).toBe(2);
    expect(pass.choices.map((c) => c.id)).toEqual(["K-hat", "K-jump"]);
    const kept = passView(snapshot({ customers: [person("c-x", "X", 2, { arrived_at: at("09:00"), picks: "K-old", pass_code: "PASS-x" })], claims: [], queue: [] }), "PASS-x", NOW)!;
    expect(kept.choices.map((c) => c.id)).toEqual(["K-hat", "K-jump", "K-old"]);
  });

  it("lets a confirmed customer choose before the day: no number yet, and check-in is their next station", () => {
    const pass = passView(snapshot(), "PASS-c-fah", NOW)!;
    expect(pass).toMatchObject({ queue_no: null, at: 0, can_pick: true });
  });

  it("does not offer choosing when there is nothing to choose, or once they are done", () => {
    expect(passView(snapshot({ choices: [] }), "PASS-c-eve", NOW)!.can_pick).toBe(false);
    expect(passView(snapshot(), "PASS-c-ben", NOW)!.can_pick).toBe(false);
  });

  it("puts them past the last station when they are finished, and tells them when their photos were sent", () => {
    expect(passView(snapshot(), "PASS-c-ann", NOW)).toMatchObject({ at: NAMES.length, photos_sent: true });
  });

  it("has no station for someone who is not coming", () => {
    expect(passView(snapshot(), "PASS-c-ice", NOW)!.at).toBeNull();
  });

  it("still carries no contact details, and no station ids", () => {
    const text = JSON.stringify(passView(snapshot(), "PASS-c-cat", NOW));
    for (const secret of [cat.email, cat.photo_email, cat.student_id, cat.whatsapp, cat.id, "s-cam"]) expect(text).not.toContain(secret);
  });
});
