import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { choiceImage, resetChoiceImages } from "@/lib/choiceImages";
import { MAX_CHOICE_BYTES, MAX_CHOICES, MAX_PICKS, choiceImageUrl, onShowNote, stillToChoose } from "@/lib/choices";
import { MAX_CELL_CHARS } from "@/lib/slips";
import { TABS } from "@/lib/schema";
import { ServiceError, addChoice, addWalkIn, progress, register, setPicks, staffReserve, updateChoice } from "@/lib/service";
import { SlipError } from "@/lib/slips";
import { parsePicks } from "@/lib/stations";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { choiceCreateInput, choicePatchInput, picksInput } from "@/lib/validate";
import { FakeSheets } from "./fakeSheets";

const T0 = new Date("2027-01-20T08:20:00+07:00");
const DAY = "2027-01-20";
const STAFF = "staff@example.com";

let sheet: FakeSheets;

function jpegBytes(bytes = 40_000): Buffer {
  const b = randomBytes(bytes);
  b[0] = 0xff;
  b[1] = 0xd8;
  b[2] = 0xff;
  return b;
}
const dataUrl = (b: Buffer) => `data:image/jpeg;base64,${b.toString("base64")}`;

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

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ServiceError || e instanceof SlipError) return e.code;
    return `other: ${String(e)}`;
  }
  return "no error";
}

const fresh = () => loadSnapshot({ fresh: true });
const picksOf = async (id: string) => {
  const c = (await fresh()).customers.find((x) => x.id === id)!;
  return { picks: parsePicks(c.picks), picked_at: c.picked_at };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  sheet = new FakeSheets();
  for (const time of ["08:30", "08:45", "09:00"]) sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  sheet.addRow(TABS.staff, [STAFF, "Staff"]);
  setSheetsApi(sheet);
  resetChoiceImages();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the props and poses staff set up", () => {
  it("keeps a new prop with its picture, and lists it after the ones added before", async () => {
    const hat = await addChoice({ kind: "prop", name: "Graduation cap", image: dataUrl(jpegBytes()) }, STAFF);
    const pose = await addChoice({ kind: "pose", name: "Jump", image: "" }, STAFF);
    const glasses = await addChoice({ kind: "prop", name: " Big glasses " }, STAFF);

    const { choices } = await fresh();
    expect(choices.map((c) => [c.kind, c.name, c.active])).toEqual([
      ["prop", "Graduation cap", true],
      ["pose", "Jump", true],
      ["prop", "Big glasses", true],
    ]);
    expect(choices[0].id).toBe(hat.id);
    expect(choices[0].bytes).toBe(40_000);
    expect(choices[1].bytes).toBe(0);
    expect(new Set([hat.id, pose.id, glasses.id]).size).toBe(3);
    expect(choices.map((c) => c.sort)).toEqual([1, 2, 3]);
  });

  it("shows a new prop without reading the sheet again", async () => {
    await fresh();
    const before = sheet.reads;
    await addChoice({ kind: "prop", name: "Balloon" }, STAFF);
    const reads = sheet.reads - before; // the fresh read the save itself makes
    expect((await loadSnapshot()).choices.map((c) => c.name)).toEqual(["Balloon"]);
    expect(sheet.reads - before).toBe(reads);
  });

  it("refuses a picture that is not a JPEG, or is too large, before writing anything", async () => {
    const png = `data:image/png;base64,${randomBytes(2000).toString("base64")}`;
    expect(await codeOf(addChoice({ kind: "prop", name: "Hat", image: png }, STAFF))).toBe("not_jpeg");
    expect(await codeOf(addChoice({ kind: "prop", name: "Hat", image: dataUrl(jpegBytes(MAX_CHOICE_BYTES + 1)) }, STAFF))).toBe("too_large");
    expect(sheet.writes).toBe(0);
    expect((await fresh()).choices).toEqual([]);
  });

  it("stores the picture across cells of at most 50,000 characters and reads it back identical", async () => {
    const bytes = jpegBytes(MAX_CHOICE_BYTES);
    const hat = await addChoice({ kind: "prop", name: "Hat", image: dataUrl(bytes) }, STAFF);
    const row = sheet.tabs.get(TABS.choices)![1];
    for (const cell of row) expect(cell.length).toBeLessThanOrEqual(MAX_CELL_CHARS);
    expect((await choiceImage(hat.id))?.equals(bytes)).toBe(true);
  });

  it("refuses a second prop with the same name, but allows a pose of that name", async () => {
    await addChoice({ kind: "prop", name: "Heart" }, STAFF);
    expect(await codeOf(addChoice({ kind: "prop", name: " heart " }, STAFF))).toBe("exists");
    expect(await codeOf(addChoice({ kind: "pose", name: "Heart" }, STAFF))).toBe("no error");
  });

  it(`stops at ${MAX_CHOICES} props and poses`, async () => {
    for (let i = 0; i < MAX_CHOICES; i++) sheet.addRow(TABS.choices, [`K-${i}`, "prop", `Prop ${i}`, "yes", String(i + 1), "", "", "0", "0"]);
    expect(await codeOf(addChoice({ kind: "prop", name: "One more" }, STAFF))).toBe("too_many");
  });

  it("renames, hides and brings back a choice, and swaps its picture for a smaller one", async () => {
    const big = jpegBytes(120_000);
    const small = jpegBytes(9_000);
    const hat = await addChoice({ kind: "prop", name: "Hat", image: dataUrl(big) }, STAFF);
    vi.setSystemTime(new Date(T0.getTime() + 60_000));

    const renamed = await updateChoice(hat.id, { name: "Top hat" }, STAFF);
    expect(renamed.name).toBe("Top hat");
    expect(renamed.updated_at).toBe("2027-01-20T08:21:00+07:00");
    await updateChoice(hat.id, { active: false }, STAFF);
    expect((await fresh()).choices[0]).toMatchObject({ name: "Top hat", active: false, bytes: 120_000 });
    await updateChoice(hat.id, { active: true }, STAFF);
    expect((await fresh()).choices[0].active).toBe(true);

    await updateChoice(hat.id, { image: dataUrl(small) }, STAFF);
    expect((await fresh()).choices[0].bytes).toBe(9_000);
    resetChoiceImages();
    // nothing of the bigger picture is left behind in the row
    expect((await choiceImage(hat.id))?.equals(small)).toBe(true);
  });

  it("refuses to rename a prop to a name another prop has, and to change one that is not there", async () => {
    await addChoice({ kind: "prop", name: "Hat" }, STAFF);
    const cap = await addChoice({ kind: "prop", name: "Cap" }, STAFF);
    expect(await codeOf(updateChoice(cap.id, { name: "HAT" }, STAFF))).toBe("exists");
    expect(await codeOf(updateChoice(cap.id, { name: "Cap" }, STAFF))).toBe("no error");
    expect(await codeOf(updateChoice("K-nope", { name: "X" }, STAFF))).toBe("not_found");
  });

  it("skips a line it cannot read in the Choices tab", async () => {
    sheet.addRow(TABS.choices, ["", "prop", "No id", "yes", "1"]);
    sheet.addRow(TABS.choices, ["K-x", "banner", "Not a prop or pose", "yes", "2"]);
    sheet.addRow(TABS.choices, ["K-y", "Pose", "Peace", "no", ""]);
    const { choices } = await fresh();
    expect(choices.map((c) => [c.id, c.kind, c.name, c.active])).toEqual([["K-y", "pose", "Peace", false]]);
  });

  it("gives a picture address that changes when the picture does, and none when there is no picture", async () => {
    const hat = await addChoice({ kind: "prop", name: "Hat", image: dataUrl(jpegBytes()) }, STAFF);
    const plain = await addChoice({ kind: "pose", name: "Smile" }, STAFF);
    const first = choiceImageUrl(hat);
    expect(first).toMatch(new RegExp(`^/api/choices/${hat.id}/image\\?v=\\w+$`));
    expect(choiceImageUrl(plain)).toBe("");
    vi.setSystemTime(new Date(T0.getTime() + 60_000));
    const changed = await updateChoice(hat.id, { image: dataUrl(jpegBytes(5000)) }, STAFF);
    expect(choiceImageUrl(changed)).not.toBe(first);
  });
});

describe("pictures of the choices", () => {
  it("reads the sheet once for all the pictures, and not at all for a choice that does not exist", async () => {
    const a = jpegBytes(30_000);
    const b = jpegBytes(20_000);
    const hat = await addChoice({ kind: "prop", name: "Hat", image: dataUrl(a) }, STAFF);
    const cap = await addChoice({ kind: "prop", name: "Cap", image: dataUrl(b) }, STAFF);
    const plain = await addChoice({ kind: "pose", name: "Smile" }, STAFF);
    await loadSnapshot();
    const before = sheet.reads;

    expect((await choiceImage(hat.id))?.equals(a)).toBe(true);
    expect((await choiceImage(cap.id))?.equals(b)).toBe(true);
    expect((await choiceImage(hat.id))?.equals(a)).toBe(true);
    expect(sheet.reads - before).toBe(1);

    expect(await choiceImage("K-nope")).toBeNull();
    expect(await choiceImage(plain.id)).toBeNull();
    expect(sheet.reads - before).toBe(1);
  });

  it("shares one read between requests that arrive together", async () => {
    const hat = await addChoice({ kind: "prop", name: "Hat", image: dataUrl(jpegBytes()) }, STAFF);
    const cap = await addChoice({ kind: "prop", name: "Cap", image: dataUrl(jpegBytes()) }, STAFF);
    await loadSnapshot();
    const before = sheet.reads;
    const got = await Promise.all([choiceImage(hat.id), choiceImage(cap.id), choiceImage(hat.id)]);
    expect(got.every(Boolean)).toBe(true);
    expect(sheet.reads - before).toBe(1);
  });

  it("serves the new picture after it was replaced", async () => {
    const hat = await addChoice({ kind: "prop", name: "Hat", image: dataUrl(jpegBytes()) }, STAFF);
    await choiceImage(hat.id);
    const next = jpegBytes(8_000);
    vi.setSystemTime(new Date(T0.getTime() + 60_000));
    await updateChoice(hat.id, { image: dataUrl(next) }, STAFF);
    expect((await choiceImage(hat.id))?.equals(next)).toBe(true);
  });
});

describe("choosing props and poses for a customer", () => {
  async function setUp() {
    const hat = await addChoice({ kind: "prop", name: "Hat" }, STAFF);
    const cap = await addChoice({ kind: "prop", name: "Cap" }, STAFF);
    const jump = await addChoice({ kind: "pose", name: "Jump" }, STAFF);
    const ann = await signUp("Ann");
    await staffReserve(ann.id, DAY, "08:30", STAFF, true);
    return { hat, cap, jump, ann };
  }

  it("saves several choices at once and notes when, and a later save replaces them", async () => {
    const { hat, cap, jump, ann } = await setUp();
    await setPicks(ann.id, [hat.id, jump.id, hat.id], { self: false });
    expect(await picksOf(ann.id)).toEqual({ picks: [hat.id, jump.id], picked_at: "2027-01-20T08:20:00+07:00" });

    vi.setSystemTime(new Date(T0.getTime() + 5 * 60_000));
    await setPicks(ann.id, [cap.id], { self: false });
    expect(await picksOf(ann.id)).toEqual({ picks: [cap.id], picked_at: "2027-01-20T08:25:00+07:00" });
  });

  it("accepts choosing nothing: the station is done, with no props", async () => {
    const { ann } = await setUp();
    await setPicks(ann.id, [], { self: false });
    expect(await picksOf(ann.id)).toEqual({ picks: [], picked_at: "2027-01-20T08:20:00+07:00" });
  });

  it("refuses a choice that does not exist, and more than the most allowed", async () => {
    const { hat, ann } = await setUp();
    expect(await codeOf(setPicks(ann.id, [hat.id, "K-nope"], { self: false }))).toBe("unknown_choice");
    const many = [];
    for (let i = 0; i < MAX_PICKS + 1; i++) many.push((await addChoice({ kind: "pose", name: `Pose ${i}` }, STAFF)).id);
    expect(await codeOf(setPicks(ann.id, many, { self: false }))).toBe("too_many");
    expect((await picksOf(ann.id)).picked_at).toBe("");
  });

  it("refuses a hidden choice as a new pick, but keeps one the customer already had", async () => {
    const { hat, cap, ann } = await setUp();
    await setPicks(ann.id, [hat.id], { self: false });
    await updateChoice(hat.id, { active: false }, STAFF);
    await updateChoice(cap.id, { active: false }, STAFF);
    expect(await codeOf(setPicks(ann.id, [hat.id], { self: false }))).toBe("no error");
    expect(await codeOf(setPicks(ann.id, [hat.id, cap.id], { self: false }))).toBe("unknown_choice");
  });

  it("lets the customer choose on their own pass once confirmed or checked in, and not before", async () => {
    const { hat, ann } = await setUp();
    const ben = await signUp("Ben"); // registered, no slot
    expect(await codeOf(setPicks(ben.id, [hat.id], { self: true }))).toBe("locked");
    expect(await codeOf(setPicks(ann.id, [hat.id], { self: true }))).toBe("no error");
    await progress(ann.id, "arrive", STAFF);
    expect(await codeOf(setPicks(ann.id, [], { self: true }))).toBe("no error");
  });

  it("stops the customer changing their choices once the shoot has started; staff still can", async () => {
    const { hat, cap, ann } = await setUp();
    await setPicks(ann.id, [hat.id], { self: true });
    await progress(ann.id, "start", STAFF);
    expect(await codeOf(setPicks(ann.id, [cap.id], { self: true }))).toBe("locked");
    expect((await picksOf(ann.id)).picks).toEqual([hat.id]);
    expect(await codeOf(setPicks(ann.id, [cap.id], { self: false }))).toBe("no error");
  });

  it("lets a walk-in choose once they are checked in", async () => {
    const { hat } = await setUp();
    const walk = await addWalkIn({ ...details("Walk"), email: "" }, STAFF);
    expect(await codeOf(setPicks(walk.id, [hat.id], { self: true }))).toBe("locked");
    await progress(walk.id, "arrive", STAFF);
    expect(await codeOf(setPicks(walk.id, [hat.id], { self: true }))).toBe("no error");
  });

  it("refuses choices for someone who is not in the sheet", async () => {
    expect(await codeOf(setPicks("C-nope", [], { self: false }))).toBe("not_found");
  });
});

describe("when no prop or pose is on show", () => {
  it("says on the props page that people are still sent to the props station", () => {
    const note = onShowNote(0, "Props table");
    expect(note).toContain('still sent to the "Props table" station');
    expect(note).toContain("remove that station");
    expect(note).not.toContain("skipped");
  });

  it("says only that nothing is on show when the team has removed the props station", () => {
    expect(onShowNote(0, null)).toBe("Nothing is on show yet.");
  });

  it("counts what is on show", () => {
    expect(onShowNote(3, "Props & pose")).toBe("3 on show.");
    expect(onShowNote(2, null)).toBe("2 on show. There is no props station now: customers choose on their own pass.");
  });

  it("does not ask staff to choose props for someone when there are none to choose", () => {
    const atProps = { place: { id: "s-props", kind: "choose" as const, name: "Props" }, picked_at: "" };
    expect(stillToChoose(atProps, true)).toBe(true);
    expect(stillToChoose(atProps, false)).toBe(false); // nothing on show: the card's button is "Next"
    expect(stillToChoose({ ...atProps, picked_at: "2027-01-20T08:30:00+07:00" }, true)).toBe(false);
    expect(stillToChoose({ place: { id: "s-cam", kind: "shoot" as const, name: "Photo" }, picked_at: "" }, true)).toBe(false);
    expect(stillToChoose({ place: null, picked_at: "" }, true)).toBe(false);
  });
});

describe("what the forms accept", () => {
  it("takes a list of choice ids, and refuses anything else", () => {
    expect(picksInput.parse({ picks: ["K-1", " K-2 "] }).picks).toEqual(["K-1", "K-2"]);
    expect(picksInput.safeParse({ picks: "K-1" }).success).toBe(false);
    expect(picksInput.safeParse({ picks: [""] }).success).toBe(false);
    expect(picksInput.safeParse({ picks: Array.from({ length: 200 }, (_, i) => `K-${i}`) }).success).toBe(false);
  });

  it("needs a kind and a name for a new choice", () => {
    expect(choiceCreateInput.parse({ kind: "pose", name: " Jump " })).toMatchObject({ kind: "pose", name: "Jump" });
    expect(choiceCreateInput.safeParse({ kind: "banner", name: "X" }).success).toBe(false);
    expect(choiceCreateInput.safeParse({ kind: "prop", name: "  " }).success).toBe(false);
    expect(choiceCreateInput.safeParse({ kind: "prop", name: "x".repeat(61) }).success).toBe(false);
  });

  it("needs something to change in an edit", () => {
    expect(choicePatchInput.parse({ active: false })).toEqual({ active: false });
    expect(choicePatchInput.safeParse({}).success).toBe(false);
    expect(choicePatchInput.safeParse({ name: "" }).success).toBe(false);
  });
});
