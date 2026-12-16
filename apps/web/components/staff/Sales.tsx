"use client";

import { useMemo, useState } from "react";
import { Stepper } from "@/components/form";
import { Card, Eyebrow, Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import { STOCK_ITEMS, saleTotal, type SaleItems } from "@/lib/pos";
import { owedOf } from "@/lib/orderPay";
import { sessionProduct } from "@/lib/products";
import { formatQueueNo } from "@/lib/stations";
import { formatDateTime, formatDay, todayBangkok } from "@/lib/time";
import type { StockItem } from "@/lib/types";
import { DayTabs } from "./DayTabs";
import { useStaff } from "./StaffData";

const EMPTY: SaleItems = { minimal_frames: 0, luxury_frames: 0, extra_prints: 0, external_prints: 0 };
type Method = "cash" | "promptpay" | "bill";
const METHOD_LABEL: Record<Method, string> = { cash: "Cash", promptpay: "PromptPay", bill: "On their bill" };

/** The POS: the day's sales, stock left, quick sales and stock received. */
export function Sales() {
  const { data, now, refresh } = useStaff();
  const [picked, setPicked] = useState("");
  if (!data) return <p className="text-sm text-[var(--tasa-muted)]">Loading…</p>;
  const today = todayBangkok(now);
  const dates = Object.keys(data.pos.days).filter(Boolean).sort();
  const days = [...dates.map((d) => ({ date: d, label: formatDay(d), note: `${baht(data.pos.days[d].total)}` })), { date: "all", label: "All days", note: baht(data.pos.days[""].total) }];
  const day = picked || (dates.includes(today) ? today : (dates[0] ?? "all"));
  const sales = data.pos.days[day === "all" ? "" : day];

  return (
    <div className="space-y-5">
      <DayTabs days={days} value={day} onChange={setPicked} />
      {data.pos.test_days.length > 0 && (
        <p className="text-xs text-[var(--tasa-muted)]">
          Left out as rehearsal days: {data.pos.test_days.map(formatDay).join(", ")} (the <code>test_days</code> setting).
        </p>
      )}
      <DaySummary sales={sales} />
      <Stock />
      <Reserved />
      <StockLog />
      <QuickSale />
      <RecentSales />
      <Downloads />
      <button type="button" onClick={() => void refresh(true)} className={`${btn.ghost} w-full`}>
        Refresh
      </button>
    </div>
  );
}

function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <li className={`flex justify-between gap-3 ${strong ? "border-t border-[var(--tasa-cream-deep)] pt-2 text-base font-bold text-[var(--tasa-navy)]" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </li>
  );
}

export function DaySummary({ sales }: { sales: NonNullable<ReturnType<typeof useStaff>["data"]>["pos"]["days"][string] }) {
  const i = sales.items;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Card>
        <Eyebrow>Money in</Eyebrow>
        <ul className="mt-2 space-y-1 text-sm">
          <Line label={`Deposits for this day's slots (${sales.deposits.count})`} value={baht(sales.deposits.amount)} />
          <Line label="Sessions, paid at the booth" value={baht(sales.booth_cash)} />
          <Line label="Sessions, paid by slip" value={baht(sales.booth_slip)} />
          <Line label="Quick sales, cash" value={baht(sales.quick_cash)} />
          <Line label="Quick sales, PromptPay" value={baht(sales.quick_promptpay)} />
          <Line label={`Bag drop-off (${sales.bags.count} bag${sales.bags.count === 1 ? "" : "s"})`} value={baht(sales.bags.amount)} />
          <Line label="Total" value={baht(sales.total)} strong />
        </ul>
      </Card>
      <Card>
        <Eyebrow>Sold</Eyebrow>
        <ul className="mt-2 space-y-1 text-sm">
          <Line label="Sessions (checked in)" value={String(i.sessions)} />
          <Line label="Minimal frames" value={String(i.minimal_frames)} />
          <Line label="Luxury frames" value={String(i.luxury_frames)} />
          <Line label="Extra prints" value={String(i.extra_prints)} />
          <Line label="Free prints" value={String(i.free_prints)} />
          <Line label="External prints" value={String(i.external_prints)} />
        </ul>
      </Card>
    </div>
  );
}

function Stock() {
  const { data, refresh } = useStaff();
  const [item, setItem] = useState<StockItem>("luxury_frame");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  if (!data) return null;

  const add = async () => {
    setBusy(true);
    setError("");
    setDone("");
    try {
      await api("/api/staff/pos/stock", { method: "POST", body: { item, qty: Number(qty), note } });
      setDone(`${Number(qty) > 0 ? "Added" : "Took off"} ${Math.abs(Number(qty))} ${STOCK_ITEMS.find((s) => s.item === item)?.label.toLowerCase()}.`);
      setQty("");
      setNote("");
      await refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Eyebrow>Stock</Eyebrow>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wider text-[var(--tasa-muted)]">
            <th className="py-1 font-semibold">Item</th>
            <th className="py-1 text-right font-semibold">Received</th>
            <th className="py-1 text-right font-semibold">Used</th>
            <th className="py-1 text-right font-semibold">Left</th>
          </tr>
        </thead>
        <tbody>
          {data.pos.stock.map((s) => (
            <tr key={s.item} className="border-t border-[var(--tasa-cream-deep)]">
              <td className="py-1.5">{s.label}</td>
              <td className="py-1.5 text-right tabular-nums">{s.received}</td>
              <td className="py-1.5 text-right tabular-nums">{s.used}</td>
              <td className={`py-1.5 text-right font-bold tabular-nums ${s.low ? "text-[var(--tasa-red)]" : "text-[var(--tasa-navy)]"}`}>
                {s.left}
                {s.low ? " · low" : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-[var(--tasa-muted)]">
        Every frame and print on the order of someone who has checked in, and every quick sale, takes stock off. An order saved before they come counts
        once they check in. Each print uses one sheet of paper, the free ones too.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_7rem_1fr_auto]">
        <select aria-label="Item" value={item} onChange={(e) => setItem(e.target.value as StockItem)} className={inputClass}>
          {STOCK_ITEMS.map((s) => (
            <option key={s.item} value={s.item}>
              {s.label}
            </option>
          ))}
        </select>
        <input aria-label="How many" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d-]/g, ""))} placeholder="e.g. 20" className={inputClass} />
        <input aria-label="Note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Note (received, counted…)" className={inputClass} />
        <button type="button" onClick={() => void add()} disabled={busy || !qty || qty === "-"} className={btn.navy}>
          {busy ? "Saving…" : "Add to stock"}
        </button>
      </div>
      <p className="mt-1 text-xs text-[var(--tasa-muted)]">Type a number to add what you received, or a minus number (-2) to take some off after a count.</p>
      {done && <p className="mt-1 text-sm text-emerald-700">{done}</p>}
      {error && <p className="mt-1 text-sm font-semibold text-[var(--tasa-red)]">{error}</p>}
    </Card>
  );
}

/** For each booth day from today on: the prints and frames of the people booked who have not checked in yet. */
function Reserved() {
  const { data, now } = useStaff();
  if (!data) return null;
  const { days, no_slot, total, after } = data.pos.reserved;
  const rows = days.length + (no_slot.sessions > 0 ? 1 : 0);
  const today = todayBangkok(now);
  const cells = (r: (typeof days)[number]) => [r.sessions, r.prints, r.free_prints, r.minimal_frames, r.luxury_frames];

  return (
    <Card>
      <Eyebrow>Reserved for each day</Eyebrow>
      {rows === 0 ? (
        <p className="mt-2 text-sm text-[var(--tasa-muted)]">Nobody is still to come.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-[var(--tasa-muted)]">
                <th className="py-1 font-semibold">Day</th>
                <th className="py-1 text-right font-semibold">Sessions</th>
                <th className="py-1 text-right font-semibold">Prints</th>
                <th className="py-1 text-right font-semibold">of them free</th>
                <th className="py-1 text-right font-semibold">Minimal frames</th>
                <th className="py-1 text-right font-semibold">Luxury frames</th>
              </tr>
            </thead>
            <tbody>
              {days.map((r) => (
                <tr key={r.date} className="border-t border-[var(--tasa-cream-deep)]">
                  <td className="py-1.5">
                    {formatDay(r.date)}
                    {r.date === today ? " · today" : ""}
                  </td>
                  {cells(r).map((n, i) => (
                    <td key={i} className="py-1.5 text-right tabular-nums">
                      {n}
                    </td>
                  ))}
                </tr>
              ))}
              {no_slot.sessions > 0 && (
                <tr className="border-t border-[var(--tasa-cream-deep)]">
                  <td className="py-1.5">No slot yet</td>
                  {cells(no_slot).map((n, i) => (
                    <td key={i} className="py-1.5 text-right tabular-nums">
                      {n}
                    </td>
                  ))}
                </tr>
              )}
              {rows > 1 && (
                <tr className="border-t border-[var(--tasa-cream-deep)] font-bold text-[var(--tasa-navy)]">
                  <td className="py-1.5">All</td>
                  {cells(total).map((n, i) => (
                    <td key={i} className="py-1.5 text-right tabular-nums">
                      {n}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-sm">
        <span className="font-semibold text-[var(--tasa-navy)]">Stock left after all of them: </span>
        {after.map((a, i) => (
          <span key={a.item}>
            {i > 0 ? " · " : ""}
            {a.label} <span className={`font-bold tabular-nums ${a.left < 0 ? "text-[var(--tasa-red)]" : "text-[var(--tasa-navy)]"}`}>{a.left}</span>
          </span>
        ))}
      </p>
      <p className="mt-2 text-xs text-[var(--tasa-muted)]">
        Everyone still to come: people booked on each day (confirmed, or their deposit slip waiting), and people registered with no slot yet, who
        can still come without one. Each counts with the order saved for them, or what they asked for when registering plus their free prints.
        Prints are sheets of paper: free and external prints too. Once someone checks in, their order moves to Used in the Stock table. When a
        frame has 0 left here, customers can no longer ask for it on the site (staff still can add it).
      </p>
    </Card>
  );
}

/** Every line typed into the Stock tab, newest first: who added or took off what, and why. */
function StockLog() {
  const { data } = useStaff();
  const [all, setAll] = useState(false);
  if (!data) return null;
  const moves = data.pos.moves;
  const shown = all ? moves : moves.slice(0, 15);
  const label = (item: StockItem) => STOCK_ITEMS.find((s) => s.item === item)?.label ?? item;

  return (
    <Card>
      <Eyebrow>Stock log</Eyebrow>
      {moves.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--tasa-muted)]">No stock added or taken off yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--tasa-cream-deep)] text-sm">
          {shown.map((m, i) => (
            <li key={`${m.at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
              <span>
                <span className="text-[var(--tasa-muted)]">{formatDateTime(m.at)}</span> · {label(m.item)}
                {m.note ? ` · ${m.note}` : ""}
              </span>
              <span className="flex items-baseline gap-2">
                <span className="text-xs text-[var(--tasa-muted)]">{m.by}</span>
                <span className={`font-bold tabular-nums ${m.qty < 0 ? "text-[var(--tasa-red)]" : "text-emerald-700"}`}>
                  {m.qty > 0 ? `+${m.qty}` : `−${Math.abs(m.qty)}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {moves.length > 15 && (
        <button type="button" onClick={() => setAll(!all)} className={`${btn.small} mt-2`}>
          {all ? "Show fewer" : `Show all ${moves.length}`}
        </button>
      )}
      <p className="mt-2 text-xs text-[var(--tasa-muted)]">
        Only what staff typed in under Stock. Frames and prints used by orders and quick sales are counted in the table above, not listed here.
      </p>
    </Card>
  );
}

const DOWNLOADS: { kind: string; label: string }[] = [
  { kind: "orders", label: "Orders" },
  { kind: "bookings", label: "Bookings & deposits" },
  { kind: "quick_sales", label: "Quick sales" },
  { kind: "stock", label: "Stock log" },
  { kind: "bags", label: "Bag drop-offs" },
  { kind: "log", label: "Change log" },
];

/** Every record as a CSV file, read fresh from the sheet, to keep or to open in Excel. */
function Downloads() {
  return (
    <Card>
      <Eyebrow>Download records</Eyebrow>
      <div className="mt-2 flex flex-wrap gap-2">
        {DOWNLOADS.map((d) => (
          <a key={d.kind} href={`/api/staff/export/${d.kind}`} download className={btn.small}>
            {d.label}
          </a>
        ))}
      </div>
      <p className="mt-2 text-xs text-[var(--tasa-muted)]">
        Each file is a CSV that opens in Excel or Google Sheets, with every record up to now: orders (one line per session, with prints, money and
        what is still owed), bookings and deposits, quick sales, stock lines, bag drop-offs, and the change log. In Orders, test accounts say{" "}
        <code>yes</code> in the <code>test</code> column.
      </p>
    </Card>
  );
}

function QuickSale() {
  const { data, now, refresh } = useStaff();
  const [items, setItems] = useState<SaleItems>(EMPTY);
  const [method, setMethod] = useState<Method>("cash");
  const [who, setWho] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const total = useMemo(() => (data ? saleTotal(data.settings, items) : 0), [data, items]);
  if (!data) return null;
  const s = data.settings;
  const rows: { key: keyof SaleItems; label: string; price: number }[] = [
    { key: "minimal_frames", label: "Minimal frame", price: s.price_minimal_frame },
    { key: "luxury_frames", label: "Luxury frame", price: s.price_luxury_frame },
    { key: "extra_prints", label: "6x4 print", price: s.price_extra_print },
    { key: "external_prints", label: "External print", price: s.price_external_print },
  ];
  // Whose bill: the sessions checked in today, in queue order.
  const today = todayBangkok(now);
  const here = data.customers
    .filter((c) => c.arrived_at.slice(0, 10) === today && !c.cancelled_at)
    .sort((a, b) => (a.queue_no ?? 999) - (b.queue_no ?? 999) || a.arrived_at.localeCompare(b.arrived_at));
  const chosen = here.find((c) => c.id === who);

  const record = async () => {
    setBusy(true);
    setError("");
    setDone("");
    try {
      if (method === "bill") {
        const r = await api<{ added: number; owed: number; name: string }>("/api/staff/pos/bill", { method: "POST", body: { ...items, customer_id: who, note } });
        setDone(`Added ${baht(r.added)} to ${r.name}'s bill. They now owe ${baht(r.owed)}: it shows on their phone, and they pay it with their order.`);
        setWho("");
      } else {
        await api("/api/staff/pos/sales", { method: "POST", body: { ...items, method, note } });
        setDone(`Sale recorded: ${baht(total)} ${method === "cash" ? "in cash" : "by PromptPay"}.`);
      }
      setItems(EMPTY);
      setNote("");
      setMethod("cash");
      await refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Eyebrow>Quick sale</Eyebrow>
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">
        For frames or prints sold on their own: paid now, or put on the bill of someone checked in today, to pay with the rest of their order.
      </p>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3">
            <label htmlFor={`sale-${r.key}`} className="text-sm">
              {r.label} <span className="text-[var(--tasa-muted)]">· {baht(r.price)}</span>
            </label>
            <Stepper id={`sale-${r.key}`} value={items[r.key]} max={50} onChange={(n) => setItems((x) => ({ ...x, [r.key]: n }))} />
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-baseline justify-between border-t border-[var(--tasa-cream-deep)] pt-2 font-bold text-[var(--tasa-navy)]">
        <span>Total</span>
        <span className="text-2xl tabular-nums text-[var(--tasa-red)]">{baht(total)}</span>
      </p>
      <div className="mt-2 flex gap-2" role="radiogroup" aria-label="Paid by">
        {(["cash", "promptpay", "bill"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={`${method === m ? btn.navy : btn.ghost} flex-1 px-2`}>
            {METHOD_LABEL[m]}
          </button>
        ))}
      </div>
      {method === "promptpay" && total > 0 && (
        <div className="mt-3 text-center">
          {s.promptpay_qr_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.promptpay_qr_image} alt="PromptPay QR code" className="mx-auto w-full max-w-[220px] rounded-xl border-2 border-[var(--tasa-cream-deep)]" />
          ) : (
            <Notice tone="warn">The PromptPay QR is not set in the Settings tab.</Notice>
          )}
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">
            Show this to the customer: {baht(total)}. Record the sale once you have seen the transfer.
          </p>
        </div>
      )}
      {method === "bill" && (
        <div className="mt-3">
          <label htmlFor="sale-who" className="text-sm font-semibold text-[var(--tasa-navy)]">
            Whose bill?
          </label>
          {here.length === 0 ? (
            <p className="mt-1 text-sm text-[var(--tasa-muted)]">Nobody has checked in today yet. Take the money now instead.</p>
          ) : (
            <select id="sale-who" value={who} onChange={(e) => setWho(e.target.value)} className={`${inputClass} mt-1`}>
              <option value="">Choose the customer…</option>
              {here.map((c) => (
                <option key={c.id} value={c.id}>
                  {`#${formatQueueNo(c.queue_no)} ${c.name} · ${sessionProduct(c, c.booking) === "outdoor" ? "Outdoor" : "Studio"}${c.round > 1 ? ` (session ${c.round})` : ""}`}
                </option>
              ))}
            </select>
          )}
          {chosen && total > 0 && (
            <p className="mt-1 text-sm text-[var(--tasa-muted)]">
              {baht(total)} goes on {chosen.name}&rsquo;s order{chosen.order_saved_at ? `, so they will owe ${baht(owedOf(chosen) + total)}` : ""}. They see it on their phone and pay with the rest of
              their order, in cash here or by PromptPay slip.
            </p>
          )}
        </div>
      )}
      <input aria-label="Note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className={`${inputClass} mt-3`} />
      <button type="button" onClick={() => void record()} disabled={busy || total <= 0 || (method === "bill" && !chosen)} className={`${btn.primary} mt-3 w-full`}>
        {busy ? "Saving…" : method === "bill" ? `Put on bill · ${baht(total)}` : `Record sale · ${baht(total)}`}
      </button>
      {done && <p className="mt-2 text-sm text-emerald-700">{done}</p>}
      {error && <p className="mt-2 text-sm font-semibold text-[var(--tasa-red)]">{error}</p>}
    </Card>
  );
}

function RecentSales() {
  const { data, refresh } = useStaff();
  const [asking, setAsking] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!data || data.pos.sales.length === 0) return null;

  const cancel = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/staff/pos/sales/${encodeURIComponent(id)}`, { method: "POST", body: { action: "void" } });
      setAsking("");
      await refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const what = (x: SaleItems) =>
    [
      x.minimal_frames && `${x.minimal_frames} minimal frame${x.minimal_frames > 1 ? "s" : ""}`,
      x.luxury_frames && `${x.luxury_frames} luxury frame${x.luxury_frames > 1 ? "s" : ""}`,
      x.extra_prints && `${x.extra_prints} print${x.extra_prints > 1 ? "s" : ""}`,
      x.external_prints && `${x.external_prints} external print${x.external_prints > 1 ? "s" : ""}`,
    ]
      .filter(Boolean)
      .join(", ");

  return (
    <Card>
      <Eyebrow>Quick sales</Eyebrow>
      <ul className="mt-2 divide-y divide-[var(--tasa-cream-deep)] text-sm">
        {data.pos.sales.map((x) => (
          <li key={x.sale_id} className={`py-2 ${x.void_at ? "text-[var(--tasa-muted)] line-through" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span>
                {formatDateTime(x.at)} · {what(x)}
                {x.note ? ` · ${x.note}` : ""}
              </span>
              <span className="font-semibold tabular-nums">
                {baht(x.total)} {x.method === "cash" ? "cash" : "PromptPay"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--tasa-muted)] no-underline">
              <span>{x.void_at ? `Voided by ${x.void_by}` : `By ${x.by}`}</span>
              {!x.void_at &&
                (asking === x.sale_id ? (
                  <span className="flex gap-2">
                    <button type="button" onClick={() => void cancel(x.sale_id)} disabled={busy} className={btn.small}>
                      {busy ? "Voiding…" : "Yes, void it"}
                    </button>
                    <button type="button" onClick={() => setAsking("")} disabled={busy} className={btn.small}>
                      Keep
                    </button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setAsking(x.sale_id)} className={btn.small}>
                    Void…
                  </button>
                ))}
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-sm font-semibold text-[var(--tasa-red)]">{error}</p>}
    </Card>
  );
}
