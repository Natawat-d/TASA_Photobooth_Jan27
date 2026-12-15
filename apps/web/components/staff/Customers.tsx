"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Notice, btn, inputClass } from "@/components/ui";
import { readRefNo } from "@/lib/deposit";
import { FILTERS, countByFilter, filterCustomers, type FilterKey } from "@/lib/staffList";
import { CustomerCard } from "./CustomerCard";
import { DetailsForm } from "./DetailsForm";
import { useStaff } from "./StaffData";

const PAGE = 40;

/**
 * The customer list: search, filter, open a card. `refNo` and `pass` (from a scanned QR code)
 * and `find` open one customer directly; `filter` opens the list on one group (the booth-day page links here that way).
 */
export function Customers({ pass = "", refNo = "", find = "", filter: startFilter = "" }: { pass?: string; refNo?: string; find?: string; filter?: string }) {
  const { data } = useStaff();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>(() => FILTERS.find((f) => f.key === startFilter)?.key ?? "all");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const jumped = useRef(false);

  const all = data?.customers;
  const counts = useMemo(() => countByFilter(all ?? []), [all]);
  const list = useMemo(() => {
    const matches = filterCustomers(all ?? [], filter, query);
    // Newest registrations first, like a sign-up sheet read from the bottom. A person's later
    // sessions are not new customers: they sit right under their first session, in order.
    const firstAt = new Map((all ?? []).map((c) => [c.id, c.created_at]));
    const person = (c: (typeof matches)[number]) => firstAt.get(c.round_of || c.id) ?? c.created_at;
    return [...matches].sort((a, b) => person(b).localeCompare(person(a)) || (a.round_of || a.id).localeCompare(b.round_of || b.id) || a.round - b.round);
  }, [all, filter, query]);

  // Arriving from a scanned pass or from the schedule: open that customer.
  const target = useMemo(() => {
    if (!all || (!refNo && !pass && !find)) return null;
    const wanted = readRefNo(refNo);
    if (refNo) return (wanted && all.find((c) => c.booking?.ref_no === wanted)) || null;
    return all.find((c) => (pass ? c.pass_code === pass : c.id === find)) ?? null;
  }, [all, refNo, pass, find]);
  const missing = Boolean(all && (refNo || pass || find) && !target);

  useEffect(() => {
    if (!target || jumped.current) return;
    jumped.current = true;
    setFilter("all");
    setQuery(target.name);
    setOpen(target.id);
  }, [target]);

  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading the customer list…</p>;

  return (
    <>
      <div className="flex gap-2">
        <label htmlFor="search" className="sr-only">
          Search customers
        </label>
        <input
          id="search"
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
          placeholder="Search name, reference number, email, student ID or phone"
          className={inputClass}
        />
        <button type="button" onClick={() => setAdding((a) => !a)} className={`${adding ? btn.ghost : btn.navy} shrink-0 whitespace-nowrap`}>
          {adding ? "Close" : "＋ Walk-in"}
        </button>
      </div>

      {adding && (
        <DetailsForm
          onClose={() => setAdding(false)}
          onSaved={(c) => {
            setFilter("all");
            setQuery(c.name);
            setOpen(c.id);
          }}
        />
      )}

      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => {
          const active = f.key === filter;
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFilter(f.key);
                setShown(PAGE);
              }}
              className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-semibold transition ${active ? "border-[var(--tasa-navy)] bg-[var(--tasa-navy)] text-white" : "border-[var(--tasa-cream-deep)] bg-white text-[var(--tasa-navy)] hover:border-[var(--tasa-navy)]/40"}`}
            >
              {f.label} <span className={active ? "text-[var(--tasa-gold)]" : "text-[var(--tasa-muted)]"}>{counts[f.key]}</span>
            </button>
          );
        })}
      </div>

      {missing && (
        <Notice tone="warn" className="mt-3">
          {refNo
            ? `No booking has the reference number ${readRefNo(refNo) ?? `"${refNo.slice(0, 20)}"`}. It may have been cancelled: search for the person by name.`
            : pass ? "That pass does not belong to anyone in the sheet." : "That customer is no longer in the sheet."}
        </Notice>
      )}

      <p className="mt-3 text-xs text-[var(--tasa-muted)]">
        {list.length} {list.length === 1 ? "customer" : "customers"}
        {query || filter !== "all" ? ` of ${data.customers.length}` : ""}
      </p>

      {list.length === 0 ? (
        <div className="mt-3 rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-10 text-center text-sm text-[var(--tasa-muted)]">
          {data.customers.length === 0 ? "Nobody has registered yet." : "Nobody matches. Try fewer letters, or clear the filter."}
        </div>
      ) : (
        <ul className="mt-2 space-y-3">
          {list.slice(0, shown).map((c) => (
            <CustomerCard key={c.id} customer={c} settings={data.settings} expanded={open === c.id} onToggle={() => setOpen((cur) => (cur === c.id ? null : c.id))} />
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className={`${btn.ghost} mt-3 w-full`}>
          Show {Math.min(PAGE, list.length - shown)} more
        </button>
      )}
    </>
  );
}
