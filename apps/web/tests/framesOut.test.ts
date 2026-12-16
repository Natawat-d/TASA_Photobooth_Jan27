// When a frame runs out (nothing left after what is reserved), customers can no longer ask for
// it on the site. Lowering is always allowed; staff are never held back.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceError, addStock, register, updateDetails } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { myView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const STAFF = "staff@example.com";
const details = (name: string, luxury_frames = 0, minimal_frames = 0) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames, luxury_frames, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const left = async (name: string) => myView(await loadSnapshot({ fresh: true }), mail(name), Date.now()).frames_left;
const refusal = async (work: Promise<unknown>) => {
  const e = await work.then(() => null, (x: unknown) => x);
  return e instanceof ServiceError ? { code: e.code, status: e.status, message: e.message } : e;
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T10:00:00+07:00"));
  setSheetsApi(new FakeSheets());
  await addStock({ item: "luxury_frame", qty: 3, note: "" }, STAFF);
});
afterEach(() => void vi.useRealTimers());

describe("frames close when they run out", () => {
  it("refuses more than what is left, and says how many are left", async () => {
    await register(mail("Ann"), details("Ann", 2));
    expect(await refusal(register(mail("Bo"), details("Bo", 2)))).toEqual({
      code: "frames_out",
      status: 409,
      message: "Only 1 luxury frame is left to reserve. Please choose 1 or fewer.",
    });
    await register(mail("Bo"), details("Bo", 1));
    expect(await refusal(register(mail("Cy"), details("Cy", 1)))).toMatchObject({ code: "frames_out", message: "Sorry, luxury frames are sold out. Please choose 0." });
  });

  it("tells the form how many each person can choose: their own plus what is left", async () => {
    await register(mail("Ann"), details("Ann", 2));
    expect(await left("Ann")).toEqual({ minimal_frames: null, luxury_frames: 3 }); // no minimal frames in stock lines: no limit
    expect(await left("Cy")).toEqual({ minimal_frames: null, luxury_frames: 1 }); // not registered yet
  });

  it("someone already holding frames keeps them, can lower them, and can take back what they freed", async () => {
    await register(mail("Ann"), details("Ann", 2));
    await register(mail("Bo"), details("Bo", 1));
    await register(mail("Ann"), { ...details("Ann", 2), notes: "same frames, new note" });
    expect(await refusal(register(mail("Ann"), details("Ann", 3)))).toMatchObject({ code: "frames_out" });
    await register(mail("Ann"), details("Ann", 1));
    await register(mail("Cy"), details("Cy", 1));
    expect(await left("Cy")).toEqual({ minimal_frames: null, luxury_frames: 1 });
  });

  it("keeps what someone had even when stock was taken off below it", async () => {
    await register(mail("Ann"), details("Ann", 3));
    await addStock({ item: "luxury_frame", qty: -2, note: "broken" }, STAFF);
    await register(mail("Ann"), { ...details("Ann", 3), notes: "still 3" });
    expect(await refusal(register(mail("Ann"), details("Ann", 4)))).toMatchObject({ code: "frames_out" });
  });

  it("staff can still add frames to a record", async () => {
    const ann = await register(mail("Ann"), details("Ann", 3));
    await updateDetails(ann.id, { luxury_frames: 5 });
    expect((await loadSnapshot({ fresh: true })).customers[0].luxury_frames).toBe(5);
  });
});
