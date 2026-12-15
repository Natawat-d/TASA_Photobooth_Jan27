"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PicksLine } from "@/components/booth/ChoicePicker";
import { QueueNumber } from "@/components/booth/QueueNumber";
import { Pill, StatusPill, btn } from "@/components/ui";
import { stillToChoose } from "@/lib/choices";
import { stationBoard } from "@/lib/board";
import { sessionProduct, sessionTag } from "@/lib/products";
import { boothBoard, dayList, defaultDay, isLate } from "@/lib/staffList";
import { formatDateTime, todayBangkok } from "@/lib/time";
import type { Settings } from "@/lib/types";
import type { ChoiceView, StaffCustomer, StationView } from "@/lib/view";
import { CopyButton } from "./CopyButton";
import { DayTabs } from "./DayTabs";
import { FolderLink } from "./FolderLink";
import { EmailComposer } from "./EmailComposer";
import { Money } from "./Money";
import { MoveButtons } from "./MoveButtons";
import { OrderForm } from "./OrderForm";
import { PhoneLinks } from "./PhoneLinks";
import { PicksPanel } from "./PicksPanel";
import { ProgressButtons } from "./ProgressButtons";
import { useStaff } from "./StaffData";
import { StationEditor } from "./StationEditor";

type Panel = "" | "picks" | "order" | "email";

/** "20 Jan, 8:31 AM" → "8:31 AM" */
const clock = (iso: string) => formatDateTime(iso).split(", ")[1] ?? "";

const slotText = (c: StaffCustomer, day: string) =>
  c.booking?.date === day ? `${c.booking.time_label} slot${sessionTag(c.booking.product)}` : `${c.source === "walk-in" ? "Walk-in" : "No slot today"}${sessionTag(sessionProduct(c, null))}`;

/**
 * One customer on the board. The name opens their sheet; the buttons are the ones for the
 * station they are at: check them in, choose their props, start or finish the shoot, take
 * the payment, or send them on to the next station.
 */
function StationCard({
  c,
  day,
  late = false,
  minutesLeft,
  extraTime = 0,
  choices,
  onOpen,
}: {
  c: StaffCustomer;
  day: string;
  late?: boolean;
  minutesLeft?: number | null;
  /** Units of extra time pressing Done now would add (the shoot is running over). */
  extraTime?: number;
  choices: ChoiceView[];
  onOpen: (panel: Panel) => void;
}) {
  const kind = c.place?.kind;
  const shooting = c.status === "shooting";
  const waiting = c.status === "arrived";
  const toChoose = stillToChoose(c, choices.some((x) => x.active));
  const over = typeof minutesLeft === "number" && minutesLeft < 0;
  return (
    <li className={`rounded-xl border-2 bg-white p-2.5 shadow-sm ${late ? "border-[var(--tasa-red)]" : shooting ? "border-[var(--tasa-navy)]" : "border-[var(--tasa-cream-deep)]"}`}>
      <div className="flex items-start gap-2">
        <QueueNumber no={c.queue_no} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onOpen("")} className="block max-w-full truncate text-left text-sm font-bold text-[var(--tasa-navy)] underline-offset-2 hover:underline">
            {c.name || "(no name)"}
            {c.round > 1 ? ` · session ${c.round}` : ""}
      {c.test === "yes" ? " · TEST" : ""}
          </button>
          <p className="text-[11px] leading-tight text-[var(--tasa-muted)]">
            {slotText(c, day)}
            {waiting ? ` · here since ${clock(c.arrived_at)}` : ""}
          </p>
        </div>
        {shooting && (
          <p className={`shrink-0 text-right leading-none ${over ? "text-[var(--tasa-red)]" : "text-[var(--tasa-navy)]"}`}>
            <span className="block text-2xl font-bold tabular-nums">{minutesLeft === null || minutesLeft === undefined ? "?" : Math.abs(minutesLeft)}</span>
            <span className="text-[9px] font-semibold uppercase tracking-wider">{over ? "min over" : "min left"}</span>
          </p>
        )}
      </div>

      {shooting && extraTime > 0 && (
        <p className="mt-1 text-[11px] font-bold text-[var(--tasa-red)]">+{extraTime} extra time at Done</p>
      )}
      {(late || kind === "checkout") && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {late && <Pill tone="red">Late</Pill>}
          {kind === "checkout" && <Money c={c} />}
          {kind === "checkout" && (c.photo_email_sent_at ? <Pill tone="green">Photos sent</Pill> : <Pill tone="gold">Photos to send</Pill>)}
        </div>
      )}
      {kind === "checkin" && c.whatsapp && (
        <p className="mt-1 text-[11px] text-[var(--tasa-muted)]">
          <PhoneLinks number={c.whatsapp} />
        </p>
      )}
      {kind !== "checkin" && !toChoose && c.status !== "done" && <PicksLine choices={choices} picks={c.pick_ids} picked={Boolean(c.picked_at)} className="mt-1.5" />}

      <div className="mt-2 space-y-1.5">
        {toChoose && (
          <button type="button" onClick={() => onOpen("picks")} className={`${btn.primary} w-full !px-3 !py-2 !text-xs`}>
            Choose props & pose
          </button>
        )}
        {kind === "choose" && c.picked_at && (
          <button type="button" onClick={() => onOpen("picks")} className="text-[11px] font-semibold text-[var(--tasa-navy)] underline">
            Change props & pose
          </button>
        )}
        {kind === "checkout" && (
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => onOpen("order")} className={`${btn.navy} !px-2 !py-2 !text-xs`}>
              Payment
            </button>
            <button type="button" onClick={() => onOpen("email")} className={`${btn.navy} !px-2 !py-2 !text-xs`}>
              Photo email
            </button>
          </div>
        )}
        {/* At check-in and at the camera the step itself is the button; anywhere else it is "next". */}
        {((kind === "checkin" && c.status !== "arrived") || kind === "shoot") && <ProgressButtons customer={c} compact only="next" />}
        {/* Until their props are chosen, sending them on is the quieter button. */}
        <MoveButtons customer={c} compact quiet={toChoose || kind === "checkout"} />
      </div>
    </li>
  );
}

/** Everything staff do for one customer at a station, in a window over the board. */
function CustomerSheet({
  c,
  day,
  panel,
  onPanel,
  onClose,
  settings,
  choices,
}: {
  c: StaffCustomer;
  day: string;
  panel: Panel;
  onPanel: (panel: Panel) => void;
  onClose: () => void;
  settings: Settings;
  choices: ChoiceView[];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const tabs: [Panel, string][] = [
    ["picks", "Props & pose"],
    ["order", "Order & payment"],
    ["email", c.photo_email_sent_at ? "Photos sent ✓" : "Photo email"],
  ];
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close(); // a click on the dimmed part around the window
      }}
      aria-label={`${c.name || "Customer"}: station actions`}
      className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-2xl border-2 border-[var(--tasa-navy)] bg-[var(--tasa-cream)] p-0 text-[var(--tasa-ink)] shadow-2xl backdrop:bg-[var(--tasa-navy)]/50"
    >
      <div className="max-h-[88vh] overflow-y-auto p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <QueueNumber no={c.queue_no} size="lg" />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-[var(--tasa-navy)]">
                {c.name || "(no name)"}
                {c.round > 1 ? ` · session ${c.round}` : ""}
      {c.test === "yes" ? " · TEST" : ""}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <StatusPill status={c.status} />
                <span className="text-xs text-[var(--tasa-muted)]">{slotText(c, day)}</span>
                <CopyButton value={c.name} label="Copy name" />
              </div>
            </div>
          </div>
          <button type="button" onClick={() => ref.current?.close()} className={`${btn.ghost} shrink-0 !px-3 !py-1.5 !text-xs`}>
            Close
          </button>
        </div>

        {(c.whatsapp || c.photo_folder_id) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--tasa-muted)]">
            {c.whatsapp && <PhoneLinks number={c.whatsapp} />}
            <FolderLink folderId={c.photo_folder_id} />
          </p>
        )}
        <PicksLine choices={choices} picks={c.pick_ids} picked={Boolean(c.picked_at)} className="mt-2" />

        <div className="mt-3 space-y-2">
          {c.place && (
            <p className="text-xs text-[var(--tasa-muted)]">
              Now at: <span className="font-bold text-[var(--tasa-navy)]">{c.place.name}</span>
            </p>
          )}
          <ProgressButtons customer={c} />
          <MoveButtons customer={c} />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" onClick={() => onPanel(panel === key ? "" : key)} aria-expanded={panel === key} className={`${panel === key ? btn.navy : btn.ghost} !px-2 !text-xs`}>
              {label}
            </button>
          ))}
        </div>
        {/* The key makes each panel start afresh for another customer. */}
        {panel === "picks" && <PicksPanel key={c.id} customer={c} choices={choices} onClose={() => onPanel("")} />}
        {panel === "order" && <OrderForm key={c.id} customer={c} settings={settings} onClose={() => onPanel("")} />}
        {panel === "email" && <EmailComposer key={c.id} customer={c} onClose={() => onPanel("")} />}

        <p className="mt-4 text-right text-xs">
          <Link href={`/staff?find=${encodeURIComponent(c.id)}`} className="font-semibold text-[var(--tasa-navy)] underline">
            Open the full card
          </Link>
        </p>
      </div>
    </dialog>
  );
}

/** One line under a station's name saying what the people in that column are doing. */
const WHAT_HAPPENS: Record<StationView["kind"], string> = {
  checkin: "Booked, not here yet",
  choose: "Choosing props",
  shoot: "At the camera",
  checkout: "Payment and photos",
  step: "At this station",
};

function Column({ id, step, station, hint, count, children }: { id: string; step: string; station: string; hint: string; count: number; children: ReactNode }) {
  return (
    <section id={id} aria-label={station} className="flex w-[82%] shrink-0 snap-start flex-col rounded-2xl bg-[var(--tasa-cream-deep)]/60 p-2 sm:w-[46%] lg:w-auto lg:shrink">
      <header className="flex items-center gap-2 px-1 pb-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--tasa-navy)] text-xs font-bold text-white">{step}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold text-[var(--tasa-navy)]">{station}</h2>
          <p className="truncate text-[10px] text-[var(--tasa-muted)]">{hint}</p>
        </div>
        <span className="text-xl font-bold tabular-nums text-[var(--tasa-navy)]">{count}</span>
      </header>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border-2 border-dashed border-[var(--tasa-navy)]/15 px-2 py-5 text-center text-xs text-[var(--tasa-muted)]">{children}</p>;

/** How many finished people the last column lists before it says "and more". */
const FINISHED_SHOWN = 8;

const EMPTY: Record<StationView["kind"], string> = {
  checkin: "Nobody is still to come.",
  choose: "Nobody is choosing.",
  shoot: "Nobody is at the camera.",
  checkout: "Nobody is checking out.",
  step: "Nobody is here.",
};

/** The booth day as a board: one column per station, one card per customer. */
export function Stations() {
  const { data, now } = useStaff();
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<{ id: string; panel: Panel } | null>(null);
  const [editing, setEditing] = useState(false);

  const days = useMemo(() => {
    const labels = new Map<string, string>();
    for (const s of data?.slots ?? []) labels.set(s.date, s.day_label);
    return [...labels.entries()].map(([date, label]) => ({ date, label, note: `${dayList(data?.customers ?? [], date).length} booked` }));
  }, [data]);

  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;

  const today = todayBangkok(now);
  const day = days.some((d) => d.date === picked) ? picked : defaultDay(days.map((d) => d.date), today);
  const at = stationBoard(data.customers, day, now, data.settings, data.stations);
  const shooting = new Map(boothBoard(data.customers, day, now, data.settings).shooting.map((s) => [s.customer.id, s]));
  const offered = data.choices.some((c) => c.active);
  const opened = open ? data.customers.find((c) => c.id === open.id) : undefined;
  const card = (c: StaffCustomer, extra: { late?: boolean } = {}) => (
    <StationCard key={c.id} c={c} day={day} late={extra.late} minutesLeft={shooting.get(c.id)?.minutesLeft} extraTime={shooting.get(c.id)?.extraTime} choices={data.choices} onOpen={(panel) => setOpen({ id: c.id, panel })} />
  );
  const hint = (station: StationView, people: StaffCustomer[]) => {
    if (station.kind === "checkin") {
      const here = people.filter((c) => c.status === "arrived").length;
      return `${here} checked in here · ${people.length - here} booked, not here yet`;
    }
    if (station.kind === "shoot") {
      const busy = people.filter((c) => c.status === "shooting").length;
      return `${busy} shooting · ${people.length - busy} waiting`;
    }
    return WHAT_HAPPENS[station.kind];
  };
  // Wide enough for a card, and as many as there are stations: more than fit scroll sideways.
  const grid = { gridTemplateColumns: `repeat(${at.columns.length + 1}, minmax(12.5rem, 1fr))` };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Stations</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-xs text-[var(--tasa-muted)]">
            {data.settings.board_open ? (
              <>
                Customers follow their number on the{" "}
                <a href="/board" target="_blank" rel="noreferrer" className="font-semibold text-[var(--tasa-navy)] underline">
                  live queue board ↗
                </a>
              </>
            ) : (
              "The public queue board is switched off (board_open in the sheet)."
            )}
          </p>
          <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={`${editing ? btn.navy : btn.ghost} !px-3 !py-1.5 !text-xs`}>
            Edit stations
          </button>
        </div>
      </div>

      {editing && <StationEditor stations={data.stations} removed={data.stations_removed} onClose={() => setEditing(false)} />}

      {days.length > 0 && (
        <div className="mt-3">
          <DayTabs days={days} value={day} onChange={setPicked} />
        </div>
      )}

      {/* On a phone the columns scroll sideways: these jump straight to one. */}
      <nav aria-label="Stations" className="mt-3 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
        {[...at.columns.map((col, i) => [`station-${col.station.id}`, `${i + 1} ${col.station.name}`, col.people.length] as const), ["station-finished", "Finished", at.finished.length] as const].map(
          ([id, label, n]) => (
            <button
              key={id}
              type="button"
              onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })}
              className="shrink-0 rounded-full border-2 border-[var(--tasa-cream-deep)] bg-white px-3 py-1 text-xs font-semibold text-[var(--tasa-navy)]"
            >
              {label} <span className="text-[var(--tasa-red)]">{n}</span>
            </button>
          ),
        )}
      </nav>

      <div style={grid} className="mt-3 flex snap-x gap-3 overflow-x-auto pb-3 lg:grid lg:items-start xl:-mx-24 2xl:-mx-48">
        {at.columns.map(({ station, people }, i) => (
          <Column key={station.id} id={`station-${station.id}`} step={String(i + 1)} station={station.name} hint={hint(station, people)} count={people.length}>
            {station.kind === "choose" && !offered && (
              <p className="mb-2 rounded-lg bg-white/70 px-2 py-1.5 text-[11px] text-[var(--tasa-muted)]">
                No props or poses are set up.{" "}
                <Link href="/staff/props" className="font-semibold text-[var(--tasa-navy)] underline">
                  Add some
                </Link>
                , or remove this station.
              </p>
            )}
            {people.length === 0 ? (
              <Empty>{EMPTY[station.kind]}</Empty>
            ) : (
              <ul className="space-y-2">{people.map((c) => card(c, { late: station.kind === "checkin" && day === today && isLate(c, now, data.settings.late_minutes) }))}</ul>
            )}
          </Column>
        ))}

        <Column id="station-finished" step="✓" station="Finished" hint="Through every station" count={at.finished.length}>
          {at.finished.length === 0 ? (
            <Empty>Nobody yet.</Empty>
          ) : (
            <ul className="space-y-1">
              {at.finished.slice(0, FINISHED_SHOWN).map((c) => (
                <li key={c.id} className="flex items-center gap-2 rounded-lg bg-white/70 px-2 py-1.5">
                  <QueueNumber no={c.queue_no} size="sm" />
                  <button type="button" onClick={() => setOpen({ id: c.id, panel: "" })} className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-[var(--tasa-navy)] underline-offset-2 hover:underline">
                    {c.name || "(no name)"}
                  </button>
                  <Money c={c} />
                </li>
              ))}
              {at.finished.length > FINISHED_SHOWN && <li className="px-2 text-[11px] text-[var(--tasa-muted)]">and {at.finished.length - FINISHED_SHOWN} more</li>}
            </ul>
          )}
        </Column>
      </div>

      {opened && open && (
        <CustomerSheet
          key={opened.id}
          c={opened}
          day={day}
          panel={open.panel}
          onPanel={(panel) => setOpen({ id: opened.id, panel })}
          onClose={() => setOpen(null)}
          settings={data.settings}
          choices={data.choices}
        />
      )}
    </>
  );
}
