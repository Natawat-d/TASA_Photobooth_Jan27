import { describe, expect, it } from "vitest";
import {
  addMinutesIso,
  formatDay,
  formatTime,
  normalizeDate,
  normalizeTime,
  nowIso,
  slotStartMs,
  todayBangkok,
} from "@/lib/time";

describe("time", () => {
  it("writes the current time as Bangkok-time ISO text", () => {
    // 2027-01-20 01:31:05 UTC is 08:31:05 in Bangkok
    const ms = Date.UTC(2027, 0, 20, 1, 31, 5);
    expect(nowIso(ms)).toBe("2027-01-20T08:31:05+07:00");
  });

  it("rolls the Bangkok date over before UTC does", () => {
    const ms = Date.UTC(2027, 0, 19, 18, 0, 0); // 01:00 on the 20th in Bangkok
    expect(todayBangkok(ms)).toBe("2027-01-20");
  });

  it("adds minutes to an ISO time", () => {
    expect(addMinutesIso("2027-01-20T08:50:00+07:00", 15)).toBe("2027-01-20T09:05:00+07:00");
  });

  it.each([
    ["8:30 AM", "08:30"],
    ["8:30", "08:30"],
    ["08:30", "08:30"],
    ["1:15 PM", "13:15"],
    ["12:00 PM", "12:00"],
    ["12:05 am", "00:05"],
    ["17:15:00", "17:15"],
  ])("normalises slot time %s to %s", (input, expected) => {
    expect(normalizeTime(input)).toBe(expected);
  });

  it.each(["", "25:00", "8:75", "soon", "13:00 PM"])("rejects slot time %j", (input) => {
    expect(normalizeTime(input)).toBeNull();
  });

  it("accepts only real YYYY-MM-DD dates", () => {
    expect(normalizeDate("2027-01-20")).toBe("2027-01-20");
    expect(normalizeDate(" 2027-01-20 ")).toBe("2027-01-20");
    expect(normalizeDate("2027-02-30")).toBeNull();
    expect(normalizeDate("20/01/2027")).toBeNull();
  });

  it("formats a slot for people", () => {
    expect(formatTime("13:15")).toBe("1:15 PM");
    expect(formatTime("08:30")).toBe("8:30 AM");
    expect(formatTime("00:05")).toBe("12:05 AM");
    expect(formatDay("2027-01-20")).toBe("Wed 20 Jan");
  });

  it("knows when a slot starts in Bangkok time", () => {
    expect(slotStartMs("2027-01-20", "08:30")).toBe(Date.UTC(2027, 0, 20, 1, 30, 0));
  });
});

describe("serverClock", () => {
  const SERVER = "2027-01-10T10:00:00+07:00";
  const serverMs = Date.parse(SERVER);

  it("follows real time on the device, however long the page was asleep", async () => {
    const { serverClock } = await import("@/lib/time");
    const deviceAtLoad = 1_000_000; // a phone whose own clock is wrong
    const clock = serverClock(SERVER, deviceAtLoad);
    expect(clock(deviceAtLoad)).toBe(serverMs);
    // twelve minutes in the banking app: no timer ran, the device clock moved on
    expect(clock(deviceAtLoad + 12 * 60_000)).toBe(serverMs + 12 * 60_000);
  });

  it("makes a 15-minute hold show 3:00 after 12 minutes away", async () => {
    const { serverClock, countdown } = await import("@/lib/time");
    const clock = serverClock(SERVER, 5_000);
    expect(countdown("2027-01-10T10:15:00+07:00", clock(5_000 + 12 * 60_000)).label).toBe("3:00");
  });

  it("falls back to the device clock when the server time is unreadable", async () => {
    const { serverClock } = await import("@/lib/time");
    expect(serverClock("", 5_000)(9_000)).toBe(9_000);
  });
});
