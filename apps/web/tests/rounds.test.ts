// A customer can come more than once: staff put them into the next round once a round is
// settled. Staff can also reset someone's status in one press. And the customer's own page
// says where they are at the booth.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { ServiceError, decideOrderSlip, nextRound, progress, register, saveOrder, startOwnRound, submitOrderSlip } from "@/lib/service";
import { collectedOn } from "@/lib/staffList";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import type { Order } from "@/lib/types";
import { findByEmail, myView, passView, staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const STAFF = "staff@example.com";
const TODAY = "2027-01-20";
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1), 0xff, 0xd9]).toString("base64")}`;

let sheet: FakeSheets;
const at = (hhmm: string) => vi.setSystemTime(new Date(`${TODAY}T${hhmm}:00+07:00`));
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const mail = (name: string) => `${name.toLowerCase()}@example.com`;
const fresh = () => loadSnapshot({ fresh: true });
const staffList = async () => staffView(await fresh(), Date.now()).customers;
const staffSees = async (id: string) => (await staffList()).find((c) => c.id === id)!;
const codeOf = async (p: Promise<unknown>) => p.then(() => "no error", (e) => (e instanceof ServiceError ? e.code : `other: ${e}`));
const order = (add: Partial<Order> = {}): Order => ({ all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, ...add });
const save = (id: string, paid: number, add: Partial<Order> = {}) => saveOrder(id, { ...order(add), note: "", balance_paid: paid }, STAFF);

/** Registers, checks in, shoots and finishes one round. */
async function finished(name: string) {
  const c = await register(mail(name), details(name));
  for (const action of ["arrive", "start", "done"] as const) await progress(c.id, action, STAFF);
  return c;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("10:00");
  sheet = new FakeSheets();
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("resetting a customer's status", () => {
  const logRows = () => sheet.tabRows(TABS.log).slice(1);

  it("puts them back to not checked in, clears the order and the cash paid, and keeps a slip they sent", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 0); // 299 owed
    await submitOrderSlip(ann.id, JPEG);
    const slipId = (await fresh()).customers.find((c) => c.id === ann.id)!.pay_slip_id;
    await decideOrderSlip(ann.id, slipId, "approve", "", STAFF); // 299 by slip
    await save(ann.id, 50, { luxury_frames: 1 }); // and 50 more in cash for a frame
    const before = await staffSees(ann.id);

    await progress(ann.id, "reset", STAFF);
    const after = await staffSees(ann.id);
    expect(after.status).toBe("registered");
    expect([after.arrived_at, after.started_at, after.done_at, after.no_show_at, after.station]).toEqual(["", "", "", "", ""]);
    expect(after.place?.kind).toBe("checkin");
    // The order and the cash are gone; the slip stays, with what it paid.
    expect([after.order_saved_at, after.balance_due, after.balance_paid]).toEqual(["", 0, 0]);
    expect([after.pay_slip_id, after.pay_status, after.paid_transfer]).toEqual([slipId, "approved", 299]);
    // Checking in again gives the same number back.
    await progress(ann.id, "arrive", STAFF);
    expect((await staffSees(ann.id)).queue_no).toBe(before.queue_no);
  });

  it("writes what was there before into the Log tab", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    await progress(ann.id, "reset", STAFF);
    const rows = logRows();
    expect(rows).toHaveLength(1);
    const [at, actor, id, name, round, action, before] = rows[0];
    expect([actor, id, name, round, action]).toEqual([STAFF, ann.id, "Ann", "1", "reset"]);
    expect(at).toMatch(/^2027-01-20T10:00/);
    expect(before).toContain("done");
    expect(before).toContain("order 299 ฿");
    expect(before).toContain("cash 299 ฿");
  });

  it("clears a no-show too", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "no_show", STAFF);
    await progress(ann.id, "reset", STAFF);
    expect((await staffSees(ann.id)).status).toBe("registered");
  });
});

describe("the next round", () => {
  it("is refused before the round is done", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    expect(await codeOf(nextRound(ann.id, STAFF))).toBe("not_done");
  });

  it("is refused while the round's order is not saved, not paid, or has a slip waiting", async () => {
    const ann = await finished("Ann");
    expect(await codeOf(nextRound(ann.id, STAFF))).toBe("round_open"); // no order saved
    await save(ann.id, 0);
    expect(await codeOf(nextRound(ann.id, STAFF))).toBe("round_open"); // 299 owed
    await submitOrderSlip(ann.id, JPEG);
    expect(await codeOf(nextRound(ann.id, STAFF))).toBe("round_open"); // the slip is being checked
    const slipId = (await fresh()).customers.find((c) => c.id === ann.id)!.pay_slip_id;
    await decideOrderSlip(ann.id, slipId, "approve", "", STAFF);
    expect(await codeOf(nextRound(ann.id, STAFF))).toBe("no error");
  });

  it("starts a new round for the same person: checked in with a new queue number and a fresh order", async () => {
    const bob = await finished("Bob"); // queue number 1
    const ann = await finished("Ann"); // queue number 2
    await save(ann.id, 299);
    at("10:40");
    const two = await nextRound(ann.id, STAFF);

    expect(two.id).not.toBe(ann.id);
    expect([two.round, two.round_of]).toEqual([2, ann.id]);
    expect([two.email, two.name, two.photo_email]).toEqual([ann.email, ann.name, ann.photo_email]);
    expect(two.pass_code).not.toBe(ann.pass_code);

    const seen = await staffSees(two.id);
    expect(seen.status).toBe("arrived");
    expect(seen.queue_no).toBe(3);
    // Checking in opened its own order at the package price, with nothing paid yet.
    expect([Boolean(seen.order_saved_at), seen.balance_due, seen.balance_paid, seen.balance.total]).toEqual([true, 299, 0, 299]);
    expect(seen.has_next_round).toBe(false);

    // The first round stays as it was, and says a later one exists.
    const one = await staffSees(ann.id);
    expect([one.status, one.balance_paid, one.has_next_round]).toEqual(["done", 299, true]);
    expect((await staffSees(bob.id)).queue_no).toBe(1);

    // The customer's own page and sign-in follow the latest round.
    expect(findByEmail(await fresh(), mail("Ann"))?.id).toBe(two.id);
    const mine = myView(await fresh(), mail("Ann"), Date.now());
    expect([mine.customer?.id, mine.customer?.round, mine.status]).toEqual([two.id, 2, "arrived"]);

    // Both rounds count in the day's takings.
    await save(two.id, 299);
    expect(collectedOn(await staffList(), TODAY)).toEqual({ amount: 598, people: 2 });
  });

  it("writes a line in the Log tab", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    const two = await nextRound(ann.id, STAFF);
    const rows = sheet.tabRows(TABS.log).slice(1);
    expect(rows.map((r) => [r[1], r[2], r[4], r[5]])).toEqual([[STAFF, ann.id, "1", "new_session"]]);
    expect(rows[0][6]).toContain(two.id);
  });

  it("keeps each round's order and payment apart", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    const two = await nextRound(ann.id, STAFF);
    for (const action of ["start", "done"] as const) await progress(two.id, action, STAFF);
    await save(two.id, 0, { luxury_frames: 1 }); // a frame in round 2, not paid yet
    const one = await staffSees(ann.id);
    const second = await staffSees(two.id);
    expect([one.order.luxury_frames, one.balance_due, one.balance_paid]).toEqual([0, 299, 299]);
    expect([second.order.luxury_frames, second.balance_due, second.balance_paid]).toEqual([1, 379, 0]);
    // The customer's page shows round 2's order, and their list shows both rounds.
    const mine = myView(await fresh(), mail("Ann"), Date.now());
    expect(mine.payment).toMatchObject({ due: 379, paid: 0, owed: 379 });
    expect(mine.rounds).toEqual([
      { round: 1, status: "done", due: 299, paid: 299, owed: 0, saved: true },
      { round: 2, status: "done", due: 379, paid: 0, owed: 379, saved: true },
    ]);
  });

  it("changes only the session it is saved on, with three sessions", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    const two = await nextRound(ann.id, STAFF);
    for (const action of ["start", "done"] as const) await progress(two.id, action, STAFF);
    await save(two.id, 299);
    const three = await nextRound(two.id, STAFF);
    for (const action of ["start", "done"] as const) await progress(three.id, action, STAFF);
    await save(three.id, 299);
    // A frame added to session 2 afterwards: only session 2 owes it.
    await save(two.id, 299, { luxury_frames: 1 });
    const money = async (id: string) => {
      const c = await staffSees(id);
      return [c.order.luxury_frames, c.balance_due, c.balance_paid];
    };
    expect(await money(ann.id)).toEqual([0, 299, 299]);
    expect(await money(two.id)).toEqual([1, 379, 299]);
    expect(await money(three.id)).toEqual([0, 299, 299]);
  });

  it("can be started by the customer from their own page, without checking them in", async () => {
    const ann = await finished("Ann");
    expect(await codeOf(startOwnRound(mail("Ann")))).toBe("round_open"); // round 1 not paid yet
    await save(ann.id, 299);
    const two = await startOwnRound(mail("Ann"));
    expect([two.round, two.round_of]).toEqual([2, ann.id]);
    expect((await staffSees(two.id)).status).toBe("registered");
    expect(await codeOf(startOwnRound(mail("Ann")))).toBe("not_done"); // round 2 has not happened yet
    const rows = sheet.tabRows(TABS.log).slice(1);
    expect(rows.map((r) => [r[1], r[5]])).toEqual([[mail("Ann"), "new_session"]]);
  });

  it("goes on to a third round from the second, and only from the latest", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    const two = await nextRound(ann.id, STAFF);
    expect(await codeOf(nextRound(ann.id, STAFF))).toBe("not_latest");
    for (const action of ["start", "done"] as const) await progress(two.id, action, STAFF);
    await save(two.id, 299);
    const three = await nextRound(two.id, STAFF);
    expect([three.round, three.round_of]).toEqual([3, ann.id]);
    expect((await staffList()).filter((c) => c.email === mail("Ann")).map((c) => c.round)).toEqual([1, 2, 3]);
  });

  it("changing their details from their page changes the latest round", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    const two = await nextRound(ann.id, STAFF);
    await register(mail("Ann"), { ...details("Ann"), whatsapp: "+66899999999" });
    expect((await staffSees(two.id)).whatsapp).toBe("+66899999999");
    expect((await staffSees(ann.id)).whatsapp).toBe("+66812345678");
  });
});

describe("where the customer is, on their own page and pass", () => {
  it("shows their queue number and station, and the minutes left at the camera", async () => {
    const ann = await register(mail("Ann"), details("Ann"));
    await progress(ann.id, "arrive", STAFF);
    let mine = myView(await fresh(), mail("Ann"), Date.now());
    expect(mine.booth).toEqual({ queue_no: 1, station: "Check in", next: "Props & pose", shooting: false, minutes_left: null });

    await progress(ann.id, "start", STAFF);
    at("10:02");
    mine = myView(await fresh(), mail("Ann"), Date.now());
    expect(mine.booth).toEqual({ queue_no: 1, station: "Photo", next: "Check out", shooting: true, minutes_left: 8 });
    expect(passView(await fresh(), ann.pass_code, Date.now())?.minutes_left).toBe(8);
  });

  it("shows nothing before check-in", async () => {
    await register(mail("Ann"), details("Ann"));
    expect(myView(await fresh(), mail("Ann"), Date.now()).booth).toBeNull();
  });

  it("sends an open pass of an earlier round on to the latest one", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    const two = await nextRound(ann.id, STAFF);
    expect(passView(await fresh(), ann.pass_code, Date.now())?.newer_pass).toBe(two.pass_code);
    expect(passView(await fresh(), two.pass_code, Date.now())?.newer_pass).toBeNull();
  });

  it("mentions the round from the second one on", async () => {
    const ann = await finished("Ann");
    await save(ann.id, 299);
    await nextRound(ann.id, STAFF);
    expect(passView(await fresh(), (await fresh()).customers.find((c) => c.round === 2)!.pass_code, Date.now())?.round).toBe(2);
    expect(passView(await fresh(), ann.pass_code, Date.now())?.round).toBe(1);
  });
});
