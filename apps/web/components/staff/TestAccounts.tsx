"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, Eyebrow, StatusPill, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { matchesQuery } from "@/lib/staffList";
import { formatDay } from "@/lib/time";
import { DayTabs } from "./DayTabs";
import { DaySummary } from "./Sales";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

/**
 * The console for testing on the live site: which customers are test accounts, and a search to
 * make someone one. A test account goes through every screen, but the sales, the stock and the
 * day's takings leave it out.
 */
export function TestAccounts() {
  const { data, putCustomer, refresh } = useStaff();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [testDay, setTestDay] = useState("");
  const people = useMemo(() => (data?.customers ?? []).filter((c) => c.round === 1), [data]);
  if (!data) return <p className="text-sm text-[var(--tasa-muted)]">Loading…</p>;
  const tests = people.filter((c) => c.test === "yes");
  const found = query.trim() ? people.filter((c) => c.test !== "yes" && matchesQuery(c, query)).slice(0, 10) : [];

  const set = async (c: StaffCustomer, test: boolean) => {
    setBusy(c.id);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { test } });
      putCustomer(out.customer);
      await refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };
  const sessions = (c: StaffCustomer) => data.customers.filter((x) => (x.round_of || x.id) === c.id).length;

  const testDays = data.pos.test_days;
  const shownDay = testDays.includes(testDay) ? testDay : (testDays[0] ?? "");

  return (
    <div className="space-y-4">
      <Card>
        <Eyebrow>Sales on the test day</Eyebrow>
        {testDays.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">
            No test day is set. Name one in the <code>test_days</code> setting of the Settings tab, for example 2026-12-15.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-[var(--tasa-muted)]">
              Everything done on the test day, test accounts included. None of it counts on the Sales tab.
            </p>
            {testDays.length > 1 && (
              <div className="mt-3">
                <DayTabs days={testDays.map((d) => ({ date: d, label: formatDay(d), note: "test" }))} value={shownDay} onChange={setTestDay} />
              </div>
            )}
            <p className="mt-3 text-sm font-semibold text-[var(--tasa-navy)]">{formatDay(shownDay)}</p>
            <div className="mt-2">
              <DaySummary sales={data.pos.test_sales[shownDay]} />
            </div>
          </>
        )}
      </Card>

      <Card>
        <Eyebrow>Test accounts</Eyebrow>
        <p className="mt-1 text-sm text-[var(--tasa-muted)]">
          Use these to try the live site: book, pay, check in, shoot and pay again. A test account goes through every screen with a <strong>TEST</strong>{" "}
          mark, but the sales, the stock and the day&rsquo;s takings leave it out. The mark covers all of a person&rsquo;s sessions. Each change goes in the Log tab.
        </p>
        {tests.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--tasa-muted)]">No test accounts yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--tasa-cream-deep)] text-sm">
            {tests.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link href={`/staff?find=${encodeURIComponent(c.id)}`} className="font-semibold text-[var(--tasa-navy)] underline">
                    {c.name || "(no name)"}
                  </Link>
                  <span className="truncate text-[var(--tasa-muted)]">{c.email || "no email"}</span>
                  <StatusPill status={c.status} />
                  {sessions(c) > 1 && <span className="text-xs text-[var(--tasa-muted)]">{sessions(c)} sessions</span>}
                </span>
                <button type="button" onClick={() => void set(c, false)} disabled={busy === c.id} className={btn.small}>
                  {busy === c.id ? "Saving…" : "Not a test account"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <Eyebrow>Make someone a test account</Eyebrow>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, student ID or phone" className={`${inputClass} mt-2`} />
        {found.length > 0 && (
          <ul className="mt-2 divide-y divide-[var(--tasa-cream-deep)] text-sm">
            {found.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-semibold text-[var(--tasa-navy)]">{c.name || "(no name)"}</span>
                  <span className="truncate text-[var(--tasa-muted)]">{c.email || "no email"}</span>
                  <StatusPill status={c.status} />
                </span>
                <button type="button" onClick={() => void set(c, true)} disabled={busy === c.id} className={btn.small}>
                  {busy === c.id ? "Saving…" : "Make test account"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {query.trim() && found.length === 0 && <p className="mt-2 text-sm text-[var(--tasa-muted)]">Nobody else matches.</p>}
        <p className="mt-3 text-xs text-[var(--tasa-muted)]">
          To test as a new customer, sign in on the site with a Google account, register, then find that name here. A real customer should never be a test account.
        </p>
      </Card>
      {error && <p className="text-sm font-semibold text-[var(--tasa-red)]">{error}</p>}
    </div>
  );
}
