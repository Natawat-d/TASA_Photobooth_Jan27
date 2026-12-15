"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { BoardPerson, PublicBoard } from "@/lib/board";
import { formatDateTime } from "@/lib/time";

/** How often the board asks for news. The answer is shared for about four seconds, however many screens ask. */
const POLL_MS = 5_000;
/** How many people the "next" list names before it only counts the rest. */
const NEXT_SHOWN = 8;

/** A queue number as the board shows it: large, gold on navy. */
function QueueNo({ person, size = "md" }: { person: BoardPerson; size?: "md" | "xl" }) {
  return (
    <span className="inline-flex flex-col items-center">
      <span className={`font-extrabold tabular-nums leading-none text-[var(--tasa-gold)] ${size === "xl" ? "text-7xl sm:text-8xl lg:text-9xl" : "text-3xl sm:text-4xl"}`}>{person.no}</span>
      {person.name && <span className={`mt-1 max-w-[9ch] truncate font-semibold text-white/80 ${size === "xl" ? "text-lg sm:text-xl" : "text-xs"}`}>{person.name}</span>}
      {person.at_camera && (
        <span className={`mt-1 rounded-full bg-[var(--tasa-red)] font-bold uppercase tracking-wider text-white ${size === "xl" ? "px-3 py-0.5 text-sm" : "px-1.5 py-px text-[9px]"}`}>At the camera</span>
      )}
      {person.outdoor && (
        <span className={`mt-1 rounded-full bg-sky-600 font-bold uppercase tracking-wider text-white ${size === "xl" ? "px-3 py-0.5 text-sm" : "px-1.5 py-px text-[9px]"}`}>Outdoor</span>
      )}
    </span>
  );
}

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto mt-16 max-w-xl rounded-3xl border-2 border-white/15 bg-white/5 px-6 py-10 text-center">
      <p className="text-2xl font-bold text-white sm:text-3xl">{title}</p>
      {children && <p className="mt-3 text-base text-white/70">{children}</p>}
    </div>
  );
}

/** The public queue board: who is at the camera, who is next, and who is at each station. */
export function LiveBoard({ initial }: { initial: PublicBoard }) {
  const [board, setBoard] = useState(initial);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await api<PublicBoard>("/api/board");
        if (!alive) return;
        setBoard(next);
        setStale(false);
      } catch {
        if (alive) setStale(true); // keep showing the last picture
      }
    };
    const poll = setInterval(() => void load(), POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  const clock = formatDateTime(board.now).split(", ")[1] ?? "";
  const quiet = board.shooting.length === 0 && board.next.length === 0 && board.stations.every((s) => s.people.length === 0);
  const more = board.next.length - NEXT_SHOWN;

  return (
    <div className="min-h-screen bg-[var(--tasa-navy)] text-white">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b-4 border-[var(--tasa-gold)] px-4 py-3 sm:px-8">
        <div className="flex items-baseline gap-3">
          <span className="text-2xl font-extrabold tracking-tight sm:text-3xl">{board.event_name}</span>
          <span className="text-[11px] font-bold uppercase tracking-[0.3em] text-[var(--tasa-gold)]">Live queue</span>
        </div>
        <p className="text-sm tabular-nums text-white/70" aria-live="off">
          {board.day_label} · {clock}
          {stale && <span className="ml-2 rounded-full bg-[var(--tasa-red)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Reconnecting…</span>}
        </p>
      </header>

      <main className="px-4 pb-10 pt-5 sm:px-8">
        {!board.open ? (
          <Message title="The queue board is switched off.">Please ask the TASA staff at the booth.</Message>
        ) : !board.booth_today ? (
          <Message title="The booth is not open today.">{board.next_day_label ? `Next booth day: ${board.next_day_label}.` : "See you next time!"}</Message>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <section aria-label="Now at the camera" className="rounded-3xl bg-[var(--tasa-red)] px-5 py-5 shadow-lg">
                <h2 className="text-xs font-bold uppercase tracking-[0.3em] text-white/90">Now at the camera</h2>
                {board.shooting.length === 0 ? (
                  <p className="py-8 text-center text-2xl font-semibold text-white/80">{quiet ? "Waiting for the first guest" : "Getting ready for the next guest"}</p>
                ) : (
                  <ul className="mt-3 flex flex-wrap items-end justify-center gap-x-10 gap-y-4">
                    {board.shooting.map((p, i) => (
                      <li key={`${p.no}-${i}`} className="text-center">
                        <QueueNo person={p} size="xl" />
                        {typeof p.minutes_left === "number" && (
                          <p className="mt-2 text-sm font-semibold text-white/90">{p.minutes_left > 0 ? `about ${p.minutes_left} min left` : "finishing now"}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Next for the photo" className="rounded-3xl bg-white/10 px-5 py-5">
                <h2 className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--tasa-gold)]">Next for the photo</h2>
                {board.next.length === 0 ? (
                  <p className="py-8 text-center text-lg text-white/60">Nobody is waiting.</p>
                ) : (
                  <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {board.next.slice(0, NEXT_SHOWN).map((p, i) => (
                      <li key={`${p.no}-${i}`} className={`rounded-2xl px-2 py-3 text-center ${p.ready ? "bg-white/15 ring-2 ring-[var(--tasa-gold)]" : "bg-white/5"}`}>
                        <QueueNo person={p} />
                        <p className={`mt-1.5 truncate text-[11px] font-semibold uppercase tracking-wider ${p.ready ? "text-[var(--tasa-gold)]" : "text-white/60"}`}>{p.ready ? "Ready" : `At ${p.station}`}</p>
                      </li>
                    ))}
                  </ol>
                )}
                {more > 0 && <p className="mt-2 text-right text-xs text-white/60">and {more} more</p>}
              </section>
            </div>

            <section aria-label="Stations" className="mt-4">
              <h2 className="text-xs font-bold uppercase tracking-[0.3em] text-white/60">Where everyone is</h2>
              <ol className="mt-2 grid gap-3 sm:grid-cols-2 lg:[grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))]">
                {board.stations.map((s, i) => (
                  <li key={`${s.name}-${i}`} className="rounded-2xl bg-white/10 px-4 py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="truncate text-base font-bold text-white">
                        <span className="mr-1.5 text-[var(--tasa-gold)]">{i + 1}</span>
                        {s.name}
                      </h3>
                      <span className="text-sm tabular-nums text-white/60">{s.people.length}</span>
                    </div>
                    {s.people.length === 0 ? (
                      <p className="mt-2 text-sm text-white/40">—</p>
                    ) : (
                      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                        {s.people.map((p, n) => (
                          <li key={`${p.no}-${n}`}>
                            <QueueNo person={p} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </section>

            <div className="mt-4 flex flex-wrap items-start justify-between gap-x-8 gap-y-3 text-sm text-white/70">
              {board.expected.length > 0 && (
                <p>
                  <span className="mr-2 text-[11px] font-bold uppercase tracking-[0.25em] text-white/50">Booked next</span>
                  {board.expected.map((e, i) => (
                    <span key={`${e.time_label}-${i}`} className="mr-3 inline-block tabular-nums">
                      {e.time_label}
                      {e.name ? ` ${e.name}` : ""}
                    </span>
                  ))}
                </p>
              )}
              <p className="tabular-nums">
                Finished today: <span className="font-bold text-white">{board.finished}</span>
              </p>
            </div>
          </>
        )}

        <p className="mt-8 text-center text-xs text-white/50">Your queue number is on your booth pass. You get it when you check in.</p>
      </main>
    </div>
  );
}
