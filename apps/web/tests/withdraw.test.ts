// Withdrawing a customer resets everything for them, as Reset does, and frees their slot.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "@/lib/schema";
import { decideOrderSlip, progress, register, saveOrder, setCancelled, staffReserve, submitOrderSlip } from "@/lib/service";
import { loadSnapshot, setSheetsApi } from "@/lib/store";
import { staffView } from "@/lib/view";
import { FakeSheets } from "./fakeSheets";

const DAY = "2027-01-20";
const STAFF = "staff@example.com";
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1), 0xff, 0xd9]).toString("base64")}`;
let sheet: FakeSheets;
const details = (name: string) => ({
  name, student_id: "125841", program: "Master's degree", photo_email: `${name.toLowerCase()}@personal.example`, whatsapp: "+66812345678",
  minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "",
});
const sees = async (id: string) => staffView(await loadSnapshot({ fresh: true }), Date.now()).customers.find((c) => c.id === id)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${DAY}T09:00:00+07:00`));
  sheet = new FakeSheets();
  sheet.addRow(TABS.slots, [DAY, "10:00", "yes", "studio"]);
  setSheetsApi(sheet);
});
afterEach(() => void vi.useRealTimers());

describe("withdrawing a customer", () => {
  it("frees the slot and resets everything: check-in, the order, the cash and the slip payment; it is logged", async () => {
    const ann = await register("ann@example.com", details("Ann"));
    await staffReserve(ann.id, DAY, "10:00", STAFF, false);
    for (const action of ["arrive", "start", "done"] as const) await progress(ann.id, action, STAFF);
    await submitOrderSlip(ann.id, JPEG);
    const slipId = (await sees(ann.id)).pay_slip_id;
    await decideOrderSlip(ann.id, slipId, "approve", "", STAFF);
    await saveOrder(ann.id, { all_prints: 1, free_prints: 1, luxury_frames: 1, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: 80 }, STAFF);

    await setCancelled(ann.id, true, STAFF);
    const after = await sees(ann.id);
    expect(after.status).toBe("cancelled");
    expect(after.booking).toBeNull();
    expect([after.arrived_at, after.started_at, after.done_at, after.station]).toEqual(["", "", "", ""]);
    expect([after.order_saved_at, after.balance_due, after.balance_paid]).toEqual(["", 0, 0]);
    // Everything paid is gone from the record (the slip picture stays in the Slips tab).
    expect([after.pay_slip_id, after.pay_status, after.paid_transfer, after.paid_at]).toEqual(["", "", 0, ""]);
    const log = sheet.tabRows(TABS.log).slice(1);
    expect(log.map((r) => r[5])).toEqual(["withdraw"]);
    expect(log[0][6]).toContain("cash 80 ฿");
    expect(log[0][6]).toContain("slip 299 ฿ (cleared)");

    // Bringing them back starts clean: no slot, nothing checked in.
    await setCancelled(ann.id, false, STAFF);
    expect((await sees(ann.id)).status).toBe("registered");
  });
});
