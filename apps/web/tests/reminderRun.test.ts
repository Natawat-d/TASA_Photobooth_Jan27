// Sending the reminder emails: each one is noted on its booking row before and after it goes,
// so it is sent once, a failure is tried again, and staff can see what happened.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveClaimOf } from "@/lib/booking";
import { MAX_REMINDERS_PER_RUN, nudgeReminders, runReminders } from "@/lib/reminderRun";
import { TABS } from "@/lib/schema";
import { bookSlot, progress, register, staffReserve } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const transport = vi.hoisted(() => ({ sendMail: vi.fn(), verify: vi.fn(), options: null as Record<string, unknown> | null }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: (options: Record<string, unknown>) => {
      transport.options = options;
      return transport;
    },
  },
}));

const BOOKED = new Date("2027-01-10T10:00:00+07:00");
const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const ORIGIN = "https://booth.example";
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00+07:00`);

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

/** A customer with a confirmed slot, booked ten days before the booth day. */
async function confirmed(name: string, time: string) {
  const customer = await register(`${name.toLowerCase()}@example.com`, details(name));
  const out = await staffReserve(customer.id, DAY, time, STAFF, true);
  if (!out.ok) throw new Error(`could not book ${time}`);
  return { customer, claimId: out.claim.claim_id };
}

const rowOf = (claimId: string) => sheet.findRow(TABS.bookings, "claim_id", claimId);
const cell = (claimId: string, header: string) => sheet.cell(TABS.bookings, rowOf(claimId), header);
const mailsTo = () => transport.sendMail.mock.calls.map(([mail]) => (mail as { to: string[] }).to.join(","));
/** Changes cells of a booking row behind the app's back, as another server or a person would. */
async function mark(claimId: string, cells: Record<string, string>) {
  const header = sheet.tabs.get(TABS.bookings)![0];
  await sheet.updateCells(TABS.bookings, rowOf(claimId), Object.entries(cells).map(([name, value]) => ({ col: header.indexOf(name), value })));
}
/** From now on the sheet refuses every change to a booking row: nothing is written. Returns how to end that. */
function refuseBookingWrites(): () => void {
  const real = sheet.updateCells;
  sheet.updateCells = async (tab, row, cells) => {
    if (tab === TABS.bookings) throw new Error("the sheet refused the write");
    return real.call(sheet, tab, row, cells);
  };
  return () => {
    sheet.updateCells = real;
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(BOOKED);
  sheet = new FakeSheets();
  for (const time of ["09:00", "09:15", "09:30", "09:45", "10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30", "11:45"]) {
    sheet.addRow(TABS.slots, [DAY, time, "yes"]);
  }
  setSheetsApi(sheet);
  transport.sendMail.mockReset();
  transport.sendMail.mockResolvedValue({});
  vi.stubEnv("EMAIL_DRY_RUN", "");
  vi.stubEnv("GMAIL_USER", "booth@example.com");
  vi.stubEnv("GMAIL_APP_PASSWORD", "not-a-real-password");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("runReminders", () => {
  it("emails a confirmed customer half an hour before their slot and notes it on the booking", async () => {
    const { claimId } = await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));

    expect(await runReminders(ORIGIN)).toEqual({ due: 1, sent: 1, test: 0, failed: 0 });

    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    const mail = transport.sendMail.mock.calls[0][0] as { to: string[]; subject: string; text: string };
    expect(mail.to).toEqual(["ann@personal.example", "ann@example.com"]);
    expect(mail.subject).toContain("9:00 AM");
    expect(mail.text).toContain("Wed 20 Jan at 9:00 AM");
    expect(mail.text).toContain("about 30 minutes");
    expect(mail.text).toContain(`${ORIGIN}/pass/`);
    expect(cell(claimId, "reminder_status")).toBe("sent");
    expect(cell(claimId, "reminder_at")).toBe("2027-01-20T08:30:00+07:00");
  });

  it("sends each reminder once, however often it runs", async () => {
    await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    await runReminders(ORIGIN);
    vi.setSystemTime(at("08:40"));
    expect(await runReminders(ORIGIN)).toEqual({ due: 0, sent: 0, test: 0, failed: 0 });
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
  });

  it("costs no read of the sheet when nobody is due", async () => {
    await confirmed("Ann", "09:00");
    vi.setSystemTime(at("07:00"));
    await loadSnapshot(); // the copy a page or the staff console has just read
    const reads = sheet.reads;
    expect(await runReminders(ORIGIN)).toEqual({ due: 0, sent: 0, test: 0, failed: 0 });
    expect(sheet.reads).toBe(reads);
    expect(transport.sendMail).not.toHaveBeenCalled();
  });

  it("notes the booking as being sent before the email leaves", async () => {
    const { claimId } = await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    let seen = "";
    transport.sendMail.mockImplementation(async () => {
      seen = cell(claimId, "reminder_status");
      return {};
    });
    await runReminders(ORIGIN);
    expect(seen).toBe("sending");
  });

  it("does not send again what another server has already sent", async () => {
    const { claimId } = await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    await loadSnapshot(); // this server's copy still shows no reminder
    // another server sends it and notes the row
    const row = rowOf(claimId);
    const header = sheet.tabs.get(TABS.bookings)![0];
    await sheet.updateCells(TABS.bookings, row, [
      { col: header.indexOf("reminder_status"), value: "sent" },
      { col: header.indexOf("reminder_at"), value: "2027-01-20T08:30:00+07:00" },
    ]);
    expect(await runReminders(ORIGIN)).toEqual({ due: 0, sent: 0, test: 0, failed: 0 });
    expect(transport.sendMail).not.toHaveBeenCalled();
  });

  it("notes a failure, and tries again a few minutes later", async () => {
    const { claimId } = await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    transport.sendMail.mockRejectedValueOnce(new Error("Gmail said no"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await runReminders(ORIGIN)).toEqual({ due: 1, sent: 0, test: 0, failed: 1 });
    expect(cell(claimId, "reminder_status")).toBe("failed");

    vi.setSystemTime(at("08:32"));
    expect((await runReminders(ORIGIN)).due).toBe(0);

    vi.setSystemTime(at("08:36"));
    expect(await runReminders(ORIGIN)).toEqual({ due: 1, sent: 1, test: 0, failed: 0 });
    expect(cell(claimId, "reminder_status")).toBe("sent");
    logged.mockRestore();
  });

  it("in email test mode sends nothing and notes that", async () => {
    const { claimId } = await confirmed("Ann", "09:00");
    vi.stubEnv("EMAIL_DRY_RUN", "1");
    const logged = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.setSystemTime(at("08:30"));

    expect(await runReminders(ORIGIN)).toEqual({ due: 1, sent: 0, test: 1, failed: 0 });
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(cell(claimId, "reminder_status")).toBe("test");
    logged.mockRestore();
  });

  it("does not send when the booking cannot be noted first, so it is never sent over and over", async () => {
    const { claimId } = await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const allow = refuseBookingWrites();
    expect(await runReminders(ORIGIN)).toEqual({ due: 1, sent: 0, test: 0, failed: 1 });
    expect(transport.sendMail).not.toHaveBeenCalled();
    allow();
    logged.mockRestore();
    expect(cell(claimId, "reminder_status")).toBe("");
  });

  it("looks again before each email: one that another server has noted meanwhile is left alone", async () => {
    await confirmed("Ann", "09:00");
    const ben = await confirmed("Ben", "09:15");
    vi.setSystemTime(at("08:50"));
    transport.sendMail.mockImplementationOnce(async () => {
      // while Ann's email is on its way, another server sends Ben's and notes it
      await mark(ben.claimId, { reminder_status: "sent", reminder_at: "2027-01-20T08:50:00+07:00" });
      return {};
    });
    await runReminders(ORIGIN);
    expect(mailsTo()).toEqual(["ann@personal.example,ann@example.com"]);
    expect(cell(ben.claimId, "reminder_status")).toBe("sent");
  });

  it("looks again before each email: a booking given up meanwhile gets no reminder", async () => {
    await confirmed("Ann", "09:00");
    const ben = await confirmed("Ben", "09:15");
    vi.setSystemTime(at("08:50"));
    transport.sendMail.mockImplementationOnce(async () => {
      await mark(ben.claimId, { status: "released" }); // staff move Ben to another time meanwhile
      return {};
    });
    await runReminders(ORIGIN);
    expect(mailsTo()).toEqual(["ann@personal.example,ann@example.com"]);
    expect(cell(ben.claimId, "reminder_status")).toBe("");
  });

  it("does not send a second time when the outcome could not be noted after the email left", async () => {
    const { claimId } = await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    let allow = () => {};
    transport.sendMail.mockImplementationOnce(async () => {
      allow = refuseBookingWrites(); // the email leaves, then the sheet stops taking changes
      return {};
    });
    expect(await runReminders(ORIGIN)).toEqual({ due: 1, sent: 1, test: 0, failed: 0 });
    expect(cell(claimId, "reminder_status")).toBe("sending");
    allow();

    vi.setSystemTime(at("08:40"));
    expect((await runReminders(ORIGIN)).due).toBe(0);
    vi.setSystemTime(at("08:50"));
    expect((await runReminders(ORIGIN, 15)).due).toBe(0);
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });

  it("stops when a run has taken long, and the next run carries on", async () => {
    sheet.addRow(TABS.settings, ["reminder_minutes", "180", ""]);
    for (const [i, time] of ["09:00", "09:15", "09:30", "09:45"].entries()) await confirmed(`P${i}`, time);
    vi.setSystemTime(at("08:50"));
    transport.sendMail.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 20_000); // a slow mail server: 20 seconds for each email
      return {};
    });
    const first = await runReminders(ORIGIN);
    expect(first).toMatchObject({ due: 4, sent: 2 });
    const second = await runReminders(ORIGIN);
    expect(second.sent).toBe(2);
    expect(transport.sendMail).toHaveBeenCalledTimes(4);
  });

  it("gives up on a mail server that does not answer, so one send cannot hold up every later run", async () => {
    await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    await runReminders(ORIGIN);
    for (const key of ["connectionTimeout", "greetingTimeout", "socketTimeout"]) {
      expect(transport.options?.[key], key).toBeGreaterThan(0);
      expect(transport.options?.[key], key).toBeLessThanOrEqual(30_000);
    }
  });

  it("reminds everyone whose time has come, soonest first, and nobody else", async () => {
    await confirmed("Ann", "09:15");
    await confirmed("Ben", "09:00");
    await confirmed("Cat", "10:00");
    const dee = await confirmed("Dee", "09:30");
    vi.setSystemTime(at("08:50"));
    await progress(dee.customer.id, "arrive", STAFF); // Dee is at the booth already (and not due yet anyway)

    expect(await runReminders(ORIGIN)).toEqual({ due: 2, sent: 2, test: 0, failed: 0 });
    expect(mailsTo()).toEqual(["ben@personal.example,ben@example.com", "ann@personal.example,ann@example.com"]);
  });

  it("starts earlier by the slack a coarse timer asks for", async () => {
    await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:20"));
    expect((await runReminders(ORIGIN, 0)).due).toBe(0);
    expect(await runReminders(ORIGIN, 15)).toEqual({ due: 1, sent: 1, test: 0, failed: 0 });
    const mail = transport.sendMail.mock.calls[0][0] as { text: string };
    expect(mail.text).toContain("about 40 minutes");
  });

  it("sends none for a slot booked only minutes before it starts", async () => {
    const customer = await register("eve@example.com", details("Eve"));
    vi.setSystemTime(at("08:45"));
    await staffReserve(customer.id, DAY, "09:00", STAFF, true);
    vi.setSystemTime(at("08:50"));
    expect((await runReminders(ORIGIN)).due).toBe(0);
  });

  it("sends none while the booking is only held, not paid", async () => {
    const customer = await register("fay@example.com", details("Fay"));
    await bookSlot(customer.id, DAY, "09:00", customer.email);
    vi.setSystemTime(at("08:40"));
    expect((await runReminders(ORIGIN)).due).toBe(0);
  });

  it("stops at a fixed number in one run, and the next run carries on", async () => {
    // Twelve people share the reminder window (a setting of 3 hours makes that possible).
    sheet.addRow(TABS.settings, ["reminder_minutes", "180", ""]);
    const times = ["09:00", "09:15", "09:30", "09:45", "10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30", "11:45"];
    for (const [i, time] of times.entries()) await confirmed(`P${i}`, time);
    vi.setSystemTime(at("08:50"));
    const first = await runReminders(ORIGIN);
    expect(first.sent).toBe(MAX_REMINDERS_PER_RUN);
    const second = await runReminders(ORIGIN);
    expect(first.sent + second.sent).toBe(12);
    expect(transport.sendMail).toHaveBeenCalledTimes(12);
  });

  it("runs one at a time on a server: a second call joins the first", async () => {
    await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    const [a, b] = await Promise.all([runReminders(ORIGIN), runReminders(ORIGIN)]);
    expect(a).toEqual(b);
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
  });

  it("does not lose the timer's wider look when a staff screen's check is under way", async () => {
    await confirmed("Ann", "09:00"); // 30 minutes to go: due for anyone
    await confirmed("Ben", "09:15"); // 45 minutes to go: due only for the timer, which looks 15 minutes further
    vi.setSystemTime(at("08:30"));
    const [screen, timer] = await Promise.all([runReminders(ORIGIN, 0), runReminders(ORIGIN, 15)]);
    expect(screen).toEqual({ due: 1, sent: 1, test: 0, failed: 0 });
    expect(timer).toEqual({ due: 1, sent: 1, test: 0, failed: 0 });
    expect(mailsTo().sort()).toEqual(["ann@personal.example,ann@example.com", "ben@personal.example,ben@example.com"].sort());
  });

  it("shows staff that the reminder went out", async () => {
    const { customer } = await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    await runReminders(ORIGIN);
    const snap = await loadSnapshot({ fresh: true });
    const view = staffView(snap, Date.now()).customers.find((c) => c.id === customer.id)!;
    expect(view.booking).toMatchObject({ reminder_status: "sent", reminder_at: "2027-01-20T08:30:00+07:00" });
    expect(liveClaimOf(snap.claims, customer.id, Date.now())?.status).toBe("confirmed");
  });
});

describe("nudgeReminders", () => {
  it("looks for due reminders at most once in a while, however many staff screens are open", async () => {
    await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:30"));
    const first = nudgeReminders(ORIGIN);
    const second = nudgeReminders(ORIGIN);
    expect(first).not.toBeNull();
    expect(second).toBeNull();
    await first;
    expect(transport.sendMail).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date(at("08:30").getTime() + 61_000));
    expect(nudgeReminders(ORIGIN)).not.toBeNull();
  });

  it("never throws: a failure is logged and the staff screen carries on", async () => {
    await confirmed("Ann", "09:00");
    vi.setSystemTime(at("08:40"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    sheet.after = () => {
      throw new Error("the sheet did not answer");
    };
    const nudge = nudgeReminders(ORIGIN);
    expect(nudge).not.toBeNull();
    await expect(nudge).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalled();
    sheet.after = null;
    logged.mockRestore();
  });
});
