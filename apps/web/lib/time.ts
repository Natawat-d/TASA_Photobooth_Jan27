// All times in the sheet are Bangkok time written as text, so the sheet never converts them.

const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad = (n: number) => String(n).padStart(2, "0");

/** e.g. 2027-01-20T08:31:05+07:00 */
export function nowIso(nowMs: number = Date.now()): string {
  const d = new Date(nowMs + BKK_OFFSET_MS);
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+07:00`
  );
}

export function todayBangkok(nowMs: number = Date.now()): string {
  return nowIso(nowMs).slice(0, 10);
}

/** Milliseconds for an ISO time, or NaN when the text is not a time. */
export function parseIsoMs(iso: string): number {
  return iso ? Date.parse(iso) : NaN;
}

export function addMinutesIso(iso: string, minutes: number): string {
  return nowIso(Date.parse(iso) + minutes * 60_000);
}

/** Accepts only a real date written YYYY-MM-DD. */
export function normalizeDate(input: string): string | null {
  const s = (input ?? "").trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return null;
  return s;
}

/** "8:30 AM", "8:30", "08:30", "17:15:00" → "HH:MM"; null when it is not a time. */
export function normalizeTime(input: string): string | null {
  const m = (input ?? "").trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ampm = m[3]?.toLowerCase();
  if (min > 59) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    if (ampm === "am") h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  } else if (h > 23) {
    return null;
  }
  return `${pad(h)}:${pad(min)}`;
}

/** "13:15" → "1:15 PM" */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

/** "2027-01-20" → "Wed 20 Jan" */
export function formatDay(date: string): string {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return date;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "2027-01-20T08:31:05+07:00" → "20 Jan, 8:31 AM" (Bangkok time) */
export function formatDateTime(iso: string): string {
  const ms = parseIsoMs(iso);
  if (!Number.isFinite(ms)) return iso;
  const local = nowIso(ms);
  const day = formatDay(local.slice(0, 10)).split(" ").slice(1).join(" ");
  return `${day}, ${formatTime(local.slice(11, 16))}`;
}

/** The moment a slot starts, as milliseconds. */
export function slotStartMs(date: string, time: string): number {
  return Date.parse(`${date}T${time}:00+07:00`);
}

/** Time left until a moment, for showing how long a hold still lasts. */
export function countdown(untilIso: string, nowMs: number): { over: boolean; label: string } {
  const left = parseIsoMs(untilIso) - nowMs;
  if (!Number.isFinite(left) || left <= 0) return { over: true, label: "0:00" };
  const seconds = Math.floor(left / 1000);
  if (seconds >= 3600) {
    return { over: false, label: `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min` };
  }
  return { over: false, label: `${Math.floor(seconds / 60)}:${pad(seconds % 60)}` };
}

/**
 * A clock that follows the server's time but is read with the device's own clock.
 * Counting timer ticks instead goes wrong on phones: timers stop while the page is in the
 * background (for example while the student is in their banking app).
 */
export function serverClock(serverNowIso: string, deviceNowMs: number): (deviceNowMs: number) => number {
  const offset = parseIsoMs(serverNowIso) - deviceNowMs;
  return (device) => device + (Number.isFinite(offset) ? offset : 0);
}
