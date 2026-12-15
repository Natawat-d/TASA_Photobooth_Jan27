// Checks the connection to the real Google Sheet by writing and reading test records.
// It only runs against prefixed tabs (e.g. test_Customers), never the real ones.
//
//   npm run live-check

import { randomBytes, randomUUID } from "node:crypto";
import { tabPrefix } from "@/lib/env";
import { insertCustomer, insertSlip, loadSnapshot, patchCustomer, readSlip } from "@/lib/store";
import { sameSlot } from "@/lib/booking";
import { bookSlot } from "@/lib/service";
import { nowIso } from "@/lib/time";
import type { Customer } from "@/lib/types";

function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) process.exitCode = 1;
}

function blankCustomer(id: string, email: string, over: Partial<Customer> = {}): Omit<Customer, "row"> {
  return {
    id, created_at: nowIso(), email, name: `Live check ${id.slice(-4)}`, student_id: "0012345", program: "Master's degree",
    photo_email: email, whatsapp: "0812345678", minimal_frames: 0, luxury_frames: 0, extra_prints: 0, notes: "=1+1",
    consent_at: nowIso(), source: "live-check", pass_code: randomUUID(), arrived_at: "", started_at: "", done_at: "",
    no_show_at: "", cancelled_at: "", order_saved_at: "", o_all_prints: 0, o_free_prints: 0, o_luxury_frames: 0,
    o_minimal_frames: 0, o_extra_time: 0, o_external_print: 0, o_note: "", balance_due: 0, balance_paid: 0, paid_at: "",
    photo_email_sent_at: "", photo_email_sent_by: "", updated_at: "", picks: "", picked_at: "", station: "", station_at: "",
    pay_slip_id: "", pay_amount: 0, pay_status: "", pay_sent_at: "", pay_reason: "", pay_decided_by: "", pay_decided_at: "", paid_transfer: 0, round: 1, round_of: "", test: "", product: "", photo_folder_id: "", ...over,
  };
}

async function main() {
  if (!tabPrefix()) {
    console.error("Refusing to run: SHEETS_TAB_PREFIX is empty, so this would write test records into the real tabs.");
    process.exit(1);
  }
  const run = randomUUID().slice(0, 8);
  const t0 = Date.now();
  const snap = await loadSnapshot({ fresh: true });
  check("read the sheet", true, `${Date.now() - t0} ms, ${snap.slots.length} slots, ${snap.customers.length} customers`);

  // What a student types must come back exactly.
  const id = `LC-${run}`;
  await insertCustomer(blankCustomer(id, `live-${run}@example.com`));
  const saved = (await loadSnapshot({ fresh: true })).customers.find((c) => c.id === id);
  check("phone number keeps its leading zero", saved?.whatsapp === "0812345678", saved?.whatsapp);
  check("student ID keeps its leading zeros", saved?.student_id === "0012345", saved?.student_id);
  check("a formula is stored as text", saved?.notes === "=1+1", saved?.notes);

  await patchCustomer(id, { whatsapp: "+66812345678" });
  const patched = (await loadSnapshot({ fresh: true })).customers.find((c) => c.id === id);
  check("an update lands on the right row", patched?.whatsapp === "+66812345678" && patched?.notes === "=1+1");

  // A slip must survive the trip through the sheet byte for byte.
  const img = randomBytes(109_614);
  img[0] = 0xff; img[1] = 0xd8; img[2] = 0xff;
  const slipId = `LS-${run}`;
  const t1 = Date.now();
  await insertSlip({ slip_id: slipId, customer_id: id, claim_id: "", created_at: nowIso(), bytes: img });
  const back = await readSlip(slipId);
  check("a 110 KB slip reads back identical", Boolean(back?.equals(img)), `${Date.now() - t1} ms`);

  // Six people going for the same slot at the same moment: exactly one may get it.
  const free = snap.slots.find(
    (s) => s.open && !snap.claims.some((c) => sameSlot(c, s)),
  );
  if (!free) {
    check("found a free slot to contend for", false, "no open slot without bookings in the test tabs");
    return;
  }
  const rivals = Array.from({ length: 6 }, (_, i) => `LR-${run}-${i}`);
  for (const rid of rivals) await insertCustomer(blankCustomer(rid, `${rid.toLowerCase()}@example.com`));
  const t2 = Date.now();
  const results = await Promise.all(rivals.map((rid) => bookSlot(rid, free.date, free.time, "live-check", { staff: free.product !== "studio", product: free.product })));
  const winners = results.filter((r) => r.ok).length;
  const taken = results.filter((r) => !r.ok && r.reason === "taken").length;
  check("six simultaneous bookings of one slot give exactly one winner", winners === 1 && taken === 5, `${winners} won, ${taken} told "taken", ${Date.now() - t2} ms`);
}

main().catch((err) => {
  console.error("Live check failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
