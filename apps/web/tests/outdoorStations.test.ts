// An outdoor session has a camera of its own. Each station says which session goes through it
// (both, studio or outdoor); each customer walks only the stations of their own session.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { addStation, moveCustomer, progress, register, staffReserve, updateStation } from "@/lib/service";
import { liveStations, moveFrom, placeOf, routeFor } from "@/lib/stations";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import type { Station } from "@/lib/types";
import { boardView } from "@/lib/board";
import { passView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const st = (id: string, name: string, kind: Station["kind"], sort: number, product: Station["product"] = ""): Station => ({
  row: 0, id, name, kind, sort, active: true, created_at: "", updated_at: "", product,
});
const SEVEN = [
  st("s-reg", "Register", "checkin", 1),
  st("s-pay", "Payment", "step", 2),
  st("s-wait", "Waiting area", "step", 3),
  st("s-cam", "Photo area", "shoot", 4),
  st("s-out", "Outdoor photo", "shoot", 5, "outdoor"),
  st("s-print", "Photo printing", "checkout", 6),
];

describe("a path for each session", () => {
  const live = liveStations(SEVEN);

  it("keeps both cameras in the day's stations", () => {
    expect(live.map((s) => s.id)).toEqual(["s-reg", "s-pay", "s-wait", "s-cam", "s-out", "s-print"]);
  });

  it("gives the studio its camera and the outdoor session its own", () => {
    expect(routeFor(live, "studio").map((s) => s.id)).toEqual(["s-reg", "s-pay", "s-wait", "s-cam", "s-print"]);
    expect(routeFor(live, "outdoor").map((s) => s.id)).toEqual(["s-reg", "s-pay", "s-wait", "s-out", "s-print"]);
  });

  it("puts someone shooting at the camera of their session, and moves them along their own path", () => {
    expect(placeOf({ status: "shooting", station: "", product: "outdoor" }, live)?.id).toBe("s-out");
    expect(placeOf({ status: "shooting", station: "", product: "studio" }, live)?.id).toBe("s-cam");
    expect(moveFrom({ status: "arrived", station: "s-wait", product: "outdoor" }, "next", live)).toBe("s-out");
    expect(moveFrom({ status: "arrived", station: "s-wait", product: "studio" }, "next", live)).toBe("s-cam");
    expect(moveFrom({ status: "done", station: "s-print", product: "outdoor" }, "back", live)).toBeNull();
  });

  it("works as before with one camera for everyone", () => {
    const one = liveStations(SEVEN.filter((s) => s.id !== "s-out"));
    expect(routeFor(one, "outdoor").map((s) => s.id)).toEqual(["s-reg", "s-pay", "s-wait", "s-cam", "s-print"]);
  });
});

describe("on the booth day", () => {
  const DAY = "2027-01-20";
  const STAFF = "staff@example.com";
  let sheet: FakeSheets;
  const details = (name: string) => ({
    name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
    minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
  });
  const fresh = () => loadSnapshot({ fresh: true });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${DAY}T09:00:00+07:00`));
    sheet = new FakeSheets();
    sheet.addRow(TABS.settings, ["outdoor_open", "yes", ""]);
    for (const p of ["studio", "outdoor"]) sheet.addRow(TABS.slots, [DAY, "10:00", "yes", p]);
    setSheetsApi(sheet);
  });
  afterEach(() => void vi.useRealTimers());

  it("staff add an outdoor camera; an outdoor customer shoots there, a studio one at the studio camera", async () => {
    const cam = await addStation({ name: "Outdoor photo", after: "ST-shoot", outdoor_camera: true }, STAFF);
    expect(cam).toMatchObject({ kind: "shoot", product: "outdoor" });
    const ann = await register("ann@example.com", details("Ann"));
    const bob = await register("bob@example.com", details("Bob"));
    await staffReserve(ann.id, DAY, "10:00", STAFF, true, "outdoor");
    await staffReserve(bob.id, DAY, "10:00", STAFF, true, "studio");
    for (const id of [ann.id, bob.id]) await progress(id, "start", STAFF);
    const v = staffView(await fresh(), Date.now());
    expect(v.customers.find((c) => c.id === ann.id)?.place?.id).toBe(cam.id);
    expect(v.customers.find((c) => c.id === bob.id)?.place?.id).toBe("ST-shoot");
    // The public board shows each at their own camera, the outdoor one marked.
    const board = boardView(await fresh(), Date.now());
    expect(board.stations.find((s) => s.name === "Outdoor photo")?.people).toEqual([{ no: "01", name: "", outdoor: true, at_camera: true }]);
    expect(board.stations.find((s) => s.name === "Photo")?.people).toEqual([{ no: "02", name: "", at_camera: true }]);
    // The outdoor customer's pass lists only their own path.
    expect(passView(await fresh(), ann.pass_code, Date.now())?.stations.map((s) => s.name)).toEqual(["Check in", "Props & pose", "Outdoor photo", "Check out"]);
  });

  it("lets the team move an outdoor camera, set who goes through a station, and remove the outdoor camera", async () => {
    const cam = await addStation({ name: "Outdoor photo", outdoor_camera: true }, STAFF);
    await updateStation("ST-choose", { product: "studio" }, STAFF); // props only for the studio
    const live = liveStations((await fresh()).stations);
    // The outdoor camera was added at the end; props are for the studio only.
    expect(routeFor(live, "outdoor").map((s) => s.name)).toEqual(["Check in", "Check out", "Outdoor photo"]);
    expect(routeFor(live, "studio").map((s) => s.name)).toEqual(["Check in", "Props & pose", "Photo", "Check out"]);
    await updateStation(cam.id, { active: false }, STAFF); // allowed: the studio camera stays
    expect(liveStations((await fresh()).stations).some((s) => s.id === cam.id)).toBe(false);
  });

  it("refuses a second outdoor camera", async () => {
    await addStation({ name: "Outdoor photo", outdoor_camera: true }, STAFF);
    await expect(addStation({ name: "Beach", outdoor_camera: true }, STAFF)).rejects.toMatchObject({ code: "exists" });
  });

  it("moves an outdoor customer from the waiting step to their own camera", async () => {
    const cam = await addStation({ name: "Outdoor photo", after: "ST-shoot", outdoor_camera: true }, STAFF);
    const ann = await register("ann@example.com", details("Ann"));
    await staffReserve(ann.id, DAY, "10:00", STAFF, true, "outdoor");
    await progress(ann.id, "arrive", STAFF);
    await moveCustomer(ann.id, "next", STAFF); // Props & pose
    await moveCustomer(ann.id, "next", STAFF); // their camera
    expect((await fresh()).customers.find((c) => c.id === ann.id)?.station).toBe(cam.id);
  });
});
