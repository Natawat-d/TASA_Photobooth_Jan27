// At check-in the site makes the customer's photos folder in Google Drive, named
// "[queue number]-[name]" inside that day's folder ("20-01-2027"), shares it by link, and the
// photo email uses its link instead of the [GG drive link] placeholder.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Node = { id: string; name: string; parent: string; folder: boolean };
const drive = vi.hoisted(() => ({
  nodes: [] as { id: string; name: string; parent: string; folder: boolean }[],
  shared: [] as { id: string; type: string; role: string }[],
  writable: true,
  calls: 0,
}));
vi.mock("@/lib/google", async () => {
  const { GoogleApiError } = await vi.importActual<typeof import("@/lib/google")>("@/lib/google");
  return {
    GoogleApiError,
    googleFetch: vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      drive.calls++;
      const u = new URL(url);
      const method = init?.method ?? "GET";
      const perm = u.pathname.match(/\/files\/([^/]+)\/permissions$/);
      if (perm && method === "POST") {
        if (!drive.writable) throw new GoogleApiError(403, "The user does not have sufficient permissions for this file.");
        const body = JSON.parse(init!.body!);
        drive.shared.push({ id: perm[1], type: body.type, role: body.role });
        return { id: "perm" };
      }
      if (u.pathname.endsWith("/files") && method === "POST") {
        if (!drive.writable) throw new GoogleApiError(403, "The user does not have sufficient permissions for this file.");
        const body = JSON.parse(init!.body!);
        const node: Node = { id: `f${drive.nodes.length + 1}`, name: body.name, parent: body.parents[0], folder: true };
        drive.nodes.push(node);
        return { id: node.id, name: node.name, webViewLink: `https://drive.example/${node.id}` };
      }
      if (u.pathname.endsWith("/files") && method === "GET") {
        const parent = (u.searchParams.get("q") ?? "").match(/'([^']+)' in parents/)?.[1];
        return { files: drive.nodes.filter((n) => n.parent === parent && n.folder).map((n) => ({ id: n.id, name: n.name, webViewLink: `https://drive.example/${n.id}` })) };
      }
      throw new Error(`unexpected Drive call ${method} ${url}`);
    }),
  };
});

// The site's sign-in is replaced, and work the routes leave for after the reply is kept here to
// run when the test says so.
const signedIn = vi.hoisted(() => ({ email: "" }));
vi.mock("@/auth", () => ({
  auth: async () => (signedIn.email ? { user: { email: signedIn.email, name: "" } } : null),
}));
const later = vi.hoisted(() => [] as (() => Promise<unknown>)[]);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => void later.push(task),
}));
const runLater = async () => {
  while (later.length) await later.shift()!();
};

import { PATCH as customerRoute } from "@/app/api/staff/customers/[id]/route";
import { TABS } from "@/lib/schema";
import { customerFolderName, dayFolderName, makeDayFolder } from "@/lib/drive";
import { ServiceError, makePhotoFolder, photoFolderOf, progress, register } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { FakeSheets } from "./fakeSheets";

const STAFF = "staff@example.com";
const DAY = "2027-01-20";
let sheet: FakeSheets;
const at = (hhmm: string) => vi.setSystemTime(new Date(`${DAY}T${hhmm}:00+07:00`));
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const customer = async (id: string) => (await fresh()).customers.find((c) => c.id === id)!;
const folderNamed = (name: string) => drive.nodes.find((n) => n.name === name);
const patch = (body: unknown) =>
  new Request("http://localhost/api/staff/customers/x", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const param = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("09:00");
  sheet = new FakeSheets();
  setSheetsApi(sheet);
  sheet.addRow(TABS.settings, ["drive_parent_folder_id", "main", ""]);
  drive.nodes.length = 0;
  drive.shared.length = 0;
  drive.writable = true;
  drive.calls = 0;
  later.length = 0;
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  signedIn.email = STAFF;
});
afterEach(() => void vi.useRealTimers());

describe("photos folder made at check-in", () => {
  it("names folders the way the team does", () => {
    expect(dayFolderName("2027-01-20")).toBe("20-01-2027");
    expect(customerFolderName(5, "Arun  Wattana ")).toBe("05-Arun Wattana");
    expect(customerFolderName(12, "Ann/Lee")).toBe("12-Ann Lee");
  });

  it("makes [queue number]-[name] in that day's folder, shares it by link, and keeps it on the customer", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    const made = await makePhotoFolder(ann.id);

    const day = folderNamed("20-01-2027");
    expect(day?.parent).toBe("main");
    const mine = folderNamed("01-Ann");
    expect(mine?.parent).toBe(day?.id);
    expect(made).toEqual({ id: mine!.id, name: "01-Ann", link: `https://drive.google.com/drive/folders/${mine!.id}` });
    expect(drive.shared).toEqual([{ id: mine!.id, type: "anyone", role: "reader" }]);
    expect((await customer(ann.id)).photo_folder_id).toBe(mine!.id);

    // Asked again (a second press, a later step): the same folder, nothing new made.
    expect((await makePhotoFolder(ann.id))?.id).toBe(mine!.id);
    expect(drive.nodes).toHaveLength(2);
  });

  it("uses the day folder already there, and the next person gets the next number", async () => {
    drive.nodes.push({ id: "d20", name: "20-1-2027", parent: "main", folder: true });
    const ann = await register(mail("Ann"), details("Ann"));
    const bob = await register(mail("Bob"), details("Bob"));
    await progress(ann.id, "arrive", STAFF);
    at("09:05");
    await progress(bob.id, "arrive", STAFF);
    await makePhotoFolder(bob.id);
    await makePhotoFolder(ann.id);
    expect(folderNamed("02-Bob")?.parent).toBe("d20");
    expect(folderNamed("01-Ann")?.parent).toBe("d20");
    expect(drive.nodes.filter((n) => n.parent === "main")).toHaveLength(1);
  });

  it("reuses a folder with that name already in the day folder", async () => {
    drive.nodes.push({ id: "d20", name: "20-01-2027", parent: "main", folder: true }, { id: "made-by-hand", name: "01-Ann", parent: "d20", folder: true });
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    expect((await makePhotoFolder(ann.id))?.id).toBe("made-by-hand");
    expect(drive.nodes).toHaveLength(2);
    expect((await customer(ann.id)).photo_folder_id).toBe("made-by-hand");
  });

  it("does nothing before check-in, or when no photos folder is set", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    expect(await makePhotoFolder(ann.id)).toBeNull();
    sheet.addRow(TABS.settings, ["drive_parent_folder_id", "", ""]);
    await progress(ann.id, "arrive", STAFF);
    expect(await makePhotoFolder(ann.id)).toBeNull();
    expect(drive.calls).toBe(0);
  });

  it("says why when Drive refuses (the folder is not shared with the site as Editor), and the check-in stands", async () => {
    drive.writable = false;
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    const err = await makePhotoFolder(ann.id).catch((e) => e);
    expect(err).toBeInstanceOf(ServiceError);
    expect((err as ServiceError).code).toBe("drive");
    expect((err as ServiceError).message).toMatch(/Editor/);
    const c = await customer(ann.id);
    expect([Boolean(c.arrived_at), c.photo_folder_id]).toEqual([true, ""]);
  });

  it("gives the photo email the folder made at check-in, without searching Drive", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    const made = await makePhotoFolder(ann.id);
    const calls = drive.calls;
    const found = await photoFolderOf(await fresh(), await customer(ann.id), false);
    expect(found).toEqual({ folder: { name: "01-Ann", link: made!.link }, problem: "" });
    expect(drive.calls).toBe(calls);
  });

  it("two presses at the same moment make one folder, not two", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    const [a, b] = await Promise.all([makePhotoFolder(ann.id), makePhotoFolder(ann.id)]);
    expect(a?.id).toBe(b?.id);
    expect(drive.nodes.map((n) => n.name)).toEqual(["20-01-2027", "01-Ann"]);
  });

  it("makes a day's folder ahead of time, once", async () => {
    const first = await makeDayFolder("main", "2027-01-21");
    expect(await makeDayFolder("main", "2027-01-21")).toEqual(first);
    expect(drive.nodes.map((n) => n.name)).toEqual(["21-01-2027"]);
  });

  it("pressing Arrived on the staff screen makes the folder after the reply", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    const res = await customerRoute(patch({ progress: { action: "arrive" } }), param(ann.id));
    expect(res.status).toBe(200);
    expect(folderNamed("01-Ann")).toBeUndefined();
    await runLater();
    expect((await customer(ann.id)).photo_folder_id).toBe(folderNamed("01-Ann")!.id);
  });

  it("someone checked in before the folder could be made gets it at the next press on their card", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    drive.writable = false;
    const arrived = (await (await customerRoute(patch({ progress: { action: "arrive" } }), param(ann.id))).json()) as { customer: { place: { id: string } } };
    await runLater();
    expect((await customer(ann.id)).photo_folder_id).toBe("");

    drive.writable = true;
    const res = await customerRoute(patch({ move: "next", from: arrived.customer.place.id }), param(ann.id));
    expect(res.status).toBe(200);
    await runLater();
    expect((await customer(ann.id)).photo_folder_id).toBe(folderNamed("01-Ann")!.id);
  });

  it("still searches by name for someone who has no folder made at check-in", async () => {
    drive.nodes.push({ id: "d20", name: "20-01-2027", parent: "main", folder: true }, { id: "hand", name: "Ann", parent: "d20", folder: true });
    const ann = await register(mail("Ann"), details("Ann"));
    const found = await photoFolderOf(await fresh(), await customer(ann.id), true);
    expect(found.folder?.link).toBe("https://drive.example/hand");
  });
});
