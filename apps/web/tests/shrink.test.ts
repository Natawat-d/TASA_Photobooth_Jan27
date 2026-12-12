import { describe, expect, it } from "vitest";
import { dataUrlBytes, fitWithin } from "@/lib/shrink";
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
