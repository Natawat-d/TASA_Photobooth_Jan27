"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { PicksLine } from "@/components/booth/ChoicePicker";
import { QueueNumber } from "@/components/booth/QueueNumber";
import { DepositedBadge, OutdoorBadge, Pill, StatusPill } from "@/components/ui";
import { stillToChoose } from "@/lib/choices";
import { baht } from "@/lib/labels";
import { sessionProduct, sessionTag } from "@/lib/products";
import { addOnsOf, boothBoard, boothExtras, collectedOn, countByFilter, dayList, defaultDay, isLate, paymentOf, type Board } from "@/lib/staffList";
import { reminderStuck } from "@/lib/reminders";
import { formatDateTime, slotStartMs, todayBangkok } from "@/lib/time";
import type { ChoiceView, StaffCustomer } from "@/lib/view";
import { DayTabs } from "./DayTabs";
import { Money } from "./Money";
import { PhoneLinks } from "./PhoneLinks";
import { ProgressButtons } from "./ProgressButtons";
import { useStaff } from "./StaffData";

/** "20 Jan, 8:31 AM" → "8:31 AM" */
const clock = (iso: string) => formatDateTime(iso).split(", ")[1] ?? "";

function NameLink({ c, className = "" }: { c: StaffCustomer; className?: string }) {
  return (
    <Link href={`/staff?find=${encodeURIComponent(c.id)}`} className={`block truncate font-semibold text-[var(--tasa-navy)] underline-offset-2 hover:underline ${className}`}>
      {c.name || "(no name)"}
      {c.round > 1 ? ` · session ${c.round}` : ""}
      {c.test === "yes" ? " · TEST" : ""}
    </Link>
  );
}

/** What the props table has for this person: still to choose, or what they chose. */
function Picks({ c, choices }: { c: StaffCustomer; choices: ChoiceView[] }) {
  if (stillToChoose(c, choices.some((x) => x.active))) return <p className="mt-1 text-xs font-semibold text-[var(--tasa-red)]">Props & pose still to choose</p>;
  return <PicksLine choices={choices} picks={c.pick_ids} picked={Boolean(c.picked_at)} className="mt-1" />;
}

function Row({ c, late, now, choices }: { c: StaffCustomer; late: boolean; now: number; choices: ChoiceView[] }) {
  const dim = c.status === "no_show" || c.status === "cancelled";
  const addOns = addOnsOf(c);
  const reminder = c.booking?.reminder_status ?? "";
  // A reminder that did not go out matters only while the person is still expected.
  const expected = c.status === "confirmed";
  const unsure = expected && reminderStuck(reminder, c.booking?.reminder_at, now);
  return (
    <li className={`rounded-2xl border-2 bg-white px-4 py-3 shadow-sm ${late ? "border-[var(--tasa-red)]" : "border-[var(--tasa-cream-deep)]"} ${dim ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="w-[5.25rem] shrink-0 whitespace-nowrap pt-0.5 text-base font-bold tabular-nums text-[var(--tasa-navy)]">{c.booking?.time_label ?? "—"}</span>
          <div className="min-w-0">
            <NameLink c={c} />
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <QueueNumber no={c.queue_no} size="sm" />
              <StatusPill status={c.status} />
              <OutdoorBadge product={sessionProduct(c, c.booking)} />
              {c.booking?.deposit_paid && <DepositedBadge />}
              {late && <Pill tone="red">Late</Pill>}
              <Money c={c} />
              {c.status === "done" && (c.photo_email_sent_at ? <Pill tone="green">Photos sent</Pill> : <Pill tone="gold">Photos to send</Pill>)}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--tasa-muted)]">
              {c.booking?.ref_no && <span className="whitespace-nowrap font-semibold tabular-nums text-[var(--tasa-navy)]">{c.booking.ref_no}</span>}
              <span>{addOns.length ? addOns.join(" · ") : "Package only"}</span>
              <PhoneLinks number={c.whatsapp} />
              {reminder === "sent" && <span>Reminder sent{c.booking?.reminder_at ? ` ${clock(c.booking.reminder_at)}` : ""}</span>}
              {expected && reminder === "failed" && <span className="font-semibold text-[var(--tasa-red)]">Reminder not sent</span>}
              {unsure && <span className="font-semibold text-[var(--tasa-red)]">Reminder may not have gone out</span>}
            </p>
            {(c.status === "arrived" || c.status === "shooting") && <Picks c={c} choices={choices} />}
          </div>
        </div>
        <ProgressButtons customer={c} compact />
      </div>
    </li>
  );
}

function BoardCard({ title, tone, children }: { title: ReactNode; tone: "navy" | "gold" | "red"; children: ReactNode }) {
  const edge = { navy: "border-[var(--tasa-navy)]", gold: "border-[var(--tasa-gold)]", red: "border-[var(--tasa-red)]" }[tone];
  return (
    <div className={`rounded-2xl border-2 border-l-8 bg-white px-4 py-3 shadow-sm ${edge}`}>
      <h2 className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)]">{title}</h2>
      {children}
    </div>
  );
}

/** "in 22 min", "due now" or "8 min late", for a booked slot. */
function untilSlot(c: StaffCustomer, now: number): string {
  if (!c.booking) return "";
  const minutes = Math.ceil((slotStartMs(c.booking.date, c.booking.time) - now) / 60_000);
  if (minutes > 0) return `in ${minutes} min`;
  return minutes === 0 ? "due now" : `${-minutes} min late`;
}

/** The live picture at the top of today's list: who is shooting, who is next, who to phone. */
function NowAndNext({ board, now, day, choices }: { board: Board; now: number; day: string; choices: ChoiceView[] }) {
  const [next, ...then] = board.queue;
  const slotOf = (c: StaffCustomer) => (c.booking?.date === day ? `${c.booking.time_label} slot${sessionTag(c.booking.product)}` : "no slot today");
  return (
    <section aria-label="Now and next" className="mt-3 grid gap-2 lg:grid-cols-2">
      <BoardCard title="Now shooting" tone="navy">
        {board.shooting.length === 0 ? (
          <p className="mt-1 text-lg font-bold text-[var(--tasa-muted)]">Nobody</p>
        ) : (
          <ul className="mt-1 space-y-3">
            {board.shooting.map(({ customer: c, minutesLeft, extraTime }) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex min-w-0 items-center gap-3">
                  <QueueNumber no={c.queue_no} />
                  <div className="min-w-0">
                    <NameLink c={c} className="text-lg" />
                    <p className="text-xs text-[var(--tasa-muted)]">
                      {slotOf(c)} · started {clock(c.started_at)}
                    </p>
                    <Picks c={c} choices={choices} />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <p className={`text-right leading-none ${minutesLeft !== null && minutesLeft < 0 ? "text-[var(--tasa-red)]" : "text-[var(--tasa-navy)]"}`}>
                    <span className="block text-3xl font-bold tabular-nums">{minutesLeft === null ? "?" : Math.abs(minutesLeft)}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider">{minutesLeft !== null && minutesLeft < 0 ? "min over" : "min left"}</span>
                    {extraTime > 0 && <span className="mt-1 block text-xs font-bold">+{extraTime} extra time</span>}
                  </p>
                  <ProgressButtons customer={c} compact />
                </div>
              </li>
            ))}
          </ul>
        )}
      </BoardCard>

      <BoardCard title="Next" tone="gold">
        {!next ? (
          <p className="mt-1 text-lg font-bold text-[var(--tasa-muted)]">Nobody is waiting</p>
        ) : (
          <>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="flex min-w-0 items-center gap-3">
                <QueueNumber no={next.queue_no} />
                <div className="min-w-0">
                  <NameLink c={next} className="text-lg" />
                  <p className="flex flex-wrap items-center gap-x-3 text-xs text-[var(--tasa-muted)]">
                    <span>{next.status === "arrived" ? `Waiting here since ${clock(next.arrived_at)} · ${slotOf(next)}` : `Not here yet · ${slotOf(next)} · ${untilSlot(next, now)}`}</span>
                    <PhoneLinks number={next.whatsapp} />
                  </p>
                  {next.status === "arrived" && <Picks c={next} choices={choices} />}
                </div>
              </div>
              <ProgressButtons customer={next} compact />
            </div>
            {then.length > 0 && (
              <p className="mt-2 border-t border-dashed border-[var(--tasa-cream-deep)] pt-2 text-xs text-[var(--tasa-muted)]">
                <span className="font-semibold text-[var(--tasa-navy)]">Then:</span>{" "}
                {then
                  .slice(0, 3)
                  .map((c) => `${c.name || "(no name)"}${c.booking?.date === day ? ` ${c.booking.time_label}${sessionTag(c.booking.product)}` : ""}${c.status === "arrived" ? " (here)" : ""}`)
                  .join(" · ")}
                {then.length > 3 ? ` · and ${then.length - 3} more` : ""}
              </p>
            )}
          </>
        )}
      </BoardCard>

      {board.toCall.length > 0 && (
        <div className="lg:col-span-2">
          <BoardCard title={`Not here yet: phone them (${board.toCall.length})`} tone="red">
            <ul className="mt-1 divide-y divide-[var(--tasa-cream-deep)]">
              {board.toCall.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                  <div className="min-w-0">
                    <NameLink c={c} />
                    <p className="flex flex-wrap items-center gap-x-3 text-xs text-[var(--tasa-muted)]">
                      <span>
                        {c.booking?.time_label}
                        {sessionTag(c.booking?.product)} · <strong className="text-[var(--tasa-red)]">{untilSlot(c, now)}</strong>
                      </span>
                      {c.whatsapp ? <PhoneLinks number={c.whatsapp} /> : <span>No phone number given</span>}
                    </p>
                  </div>
                  <ProgressButtons customer={c} compact />
                </li>
              ))}
            </ul>
          </BoardCard>
        </div>
      )}
    </section>
  );
}

/** The booth-day list: who is shooting, who is next, who is due, who is done. */
export function Today() {
  const { data, now } = useStaff();
  const [picked, setPicked] = useState("");

  const days = useMemo(() => {
    const labels = new Map<string, string>();
    for (const s of data?.slots ?? []) labels.set(s.date, s.day_label);
    return [...labels.entries()].map(([date, label]) => ({ date, label, note: `${dayList(data?.customers ?? [], date).length} booked` }));
  }, [data]);
  const followUp = useMemo(() => countByFilter(data?.customers ?? []), [data]);

  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;

  const today = todayBangkok(now);
  const day = days.some((d) => d.date === picked) ? picked : defaultDay(days.map((d) => d.date), today);
  const booked = dayList(data.customers, day);
  // People at the booth who have no slot on this day (walk-ins, or someone who came on another day).
  const extras = boothExtras(data.customers, day);
  const count = (statuses: string[]) => booked.filter((c) => statuses.includes(c.status)).length + extras.filter((c) => statuses.includes(c.status)).length;
  const tiles = [
    ["Still to come", booked.filter((c) => c.status === "confirmed").length],
    ["Waiting here", count(["arrived"])],
    ["Shooting", count(["shooting"])],
    ["Done", count(["done"])],
  ] as const;
  const collected = collectedOn(data.customers, day);

  return (
    <>
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Booth day</h1>
      {days.length > 0 && (
        <div className="mt-3">
          <DayTabs days={days} value={day} onChange={setPicked} />
        </div>
      )}

      {day === today && <NowAndNext board={boothBoard(data.customers, day, now, data.settings)} now={now} day={day} choices={data.choices} />}

      <ul className="mt-3 grid grid-cols-4 gap-2 text-center">
        {tiles.map(([label, n]) => (
          <li key={label} className="rounded-xl border-2 border-[var(--tasa-cream-deep)] bg-white px-2 py-2">
            <span className="block text-2xl font-bold tabular-nums text-[var(--tasa-navy)]">{n}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--tasa-muted)]">{label}</span>
          </li>
        ))}
      </ul>

      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--tasa-muted)]">
        <span>
          Paid at the booth on this day: <strong className="text-[var(--tasa-navy)]">{baht(collected.amount)}</strong>
          {collected.people > 0 ? ` from ${collected.people} ${collected.people === 1 ? "person" : "people"}` : ""}
        </span>
        <Link href="/staff?filter=to_pay" className="font-semibold text-[var(--tasa-navy)] underline">
          Done, not paid: {followUp.to_pay}
        </Link>
        <Link href="/staff?filter=photos" className="font-semibold text-[var(--tasa-navy)] underline">
          Photos to send: {followUp.photos}
        </Link>
        <Link href="/staff/stations" className="font-semibold text-[var(--tasa-navy)] underline">
          See everyone by station
        </Link>
      </p>

      {extras.length > 0 && (
        <>
          <h2 className="mt-5 text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)]">At the booth without a slot today</h2>
          <ul className="mt-2 space-y-2">
            {extras.map((c) => (
              <Row key={c.id} c={c} late={false} now={now} choices={data.choices} />
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-5 text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)]">Booked slots</h2>
      {booked.length === 0 ? (
        <div className="mt-2 rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-10 text-center text-sm text-[var(--tasa-muted)]">
          Nobody is booked on this day yet.
        </div>
      ) : (
        <ul className="mt-2 space-y-2">
          {booked.map((c) => (
            <Row key={c.id} c={c} late={day === today && isLate(c, now, data.settings.late_minutes)} now={now} choices={data.choices} />
          ))}
        </ul>
      )}
    </>
  );
}
