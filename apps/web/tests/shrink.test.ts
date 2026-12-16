import { describe, expect, it } from "vitest";
import { dataUrlBytes, fitWithin, smallestJpeg } from "@/lib/shrink";
import { countdown } from "@/lib/time";

describe("fitWithin", () => {
  it("scales a tall phone screenshot so its long side is 800", () => {
    expect(fitWithin(1170, 2532, 800)).toEqual({ width: 370, height: 800 });
  });
  it("scales a wide picture by its width", () => {
    expect(fitWithin(4000, 3000, 800)).toEqual({ width: 800, height: 600 });
  });
  it("never enlarges a small picture", () => {
    expect(fitWithin(400, 300, 800)).toEqual({ width: 400, height: 300 });
  });
  it("never returns a side of zero", () => {
    expect(fitWithin(10_000, 3, 800)).toEqual({ width: 800, height: 1 });
  });
});

describe("dataUrlBytes", () => {
  it("counts the bytes the picture really has, not the length of the text", () => {
    const bytes = Buffer.alloc(1000, 7);
    expect(dataUrlBytes(`data:image/jpeg;base64,${bytes.toString("base64")}`)).toBe(1000);
    expect(dataUrlBytes(`data:image/jpeg;base64,${Buffer.alloc(1001, 7).toString("base64")}`)).toBe(1001);
  });
});

describe("smallestJpeg", () => {
  const jpeg = (bytes: number) => `data:image/jpeg;base64,${Buffer.alloc(bytes, 7).toString("base64")}`;
  const SIDES = [800, 640, 480, 360];

  it("keeps the first try that is small enough, lowering the quality before the size", () => {
    const tried: string[] = [];
    const out = smallestJpeg((side, q) => (tried.push(`${side}@${q}`), jpeg(q <= 0.5 ? 100_000 : 400_000)), SIDES, 280_000);
    expect(out).toEqual({ ok: true, dataUrl: jpeg(100_000) });
    expect(tried).toEqual(["800@0.72", "800@0.6", "800@0.5"]);
  });

  it("says the phone made no JPEG when the browser returns an empty picture, not that it is too detailed", () => {
    const tried: number[] = [];
    expect(smallestJpeg((side) => (tried.push(side), "data:,"), SIDES, 280_000)).toEqual({ ok: false, reason: "no_jpeg" });
    expect(smallestJpeg(() => null, SIDES, 280_000)).toEqual({ ok: false, reason: "no_jpeg" });
    expect(smallestJpeg(() => "data:image/png;base64,AAAA", SIDES, 280_000)).toEqual({ ok: false, reason: "no_jpeg" });
    expect([...new Set(tried)]).toEqual(SIDES); // every size was tried, the smaller ones need less memory
  });

  it("uses a smaller size when the phone cannot make the bigger one", () => {
    const out = smallestJpeg((side) => (side > 480 ? "data:," : jpeg(50_000)), SIDES, 280_000);
    expect(out).toEqual({ ok: true, dataUrl: jpeg(50_000) });
  });

  it("says too detailed only when real JPEGs stay over the limit at every size", () => {
    expect(smallestJpeg(() => jpeg(300_000), SIDES, 280_000)).toEqual({ ok: false, reason: "too_big" });
  });
});

describe("countdown", () => {
  const now = Date.parse("2027-01-10T10:00:00+07:00");
  it("shows minutes and seconds left", () => {
    expect(countdown("2027-01-10T10:12:05+07:00", now)).toEqual({ over: false, label: "12:05" });
  });
  it("shows hours when more than an hour is left", () => {
    expect(countdown("2027-01-11T09:30:00+07:00", now)).toEqual({ over: false, label: "23 h 30 min" });
  });
  it("says when the time has run out, or was never set", () => {
    expect(countdown("2027-01-10T09:59:59+07:00", now)).toEqual({ over: true, label: "0:00" });
    expect(countdown("", now)).toEqual({ over: true, label: "0:00" });
  });
});
