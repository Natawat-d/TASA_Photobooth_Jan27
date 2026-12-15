"use client";

import { useState, type FormEvent } from "react";
import { Card, Eyebrow, Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { KIND_LABEL, MAX_STATIONS, MAX_STATION_NAME } from "@/lib/stations";
import type { StationView } from "@/lib/view";
import { useStaff } from "./StaffData";

const HINT: Record<StationView["kind"], string> = {
  checkin: "Always first. People get their queue number here.",
  choose: "Staff tick the props and pose here.",
  shoot: "Always there. Start shoot and Done happen here.",
  checkout: "Payment and the photo email are here.",
  step: "A step of your own.",
};

/** Sends one change to the stations and reads the list again. */
function useStationChange() {
  const { refresh } = useStaff();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const send = async (name: string, url: string, method: "POST" | "PATCH", body: Record<string, unknown>): Promise<boolean> => {
    setBusy(name);
    setError("");
    try {
      await api(url, { method, body });
      await refresh(true);
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    } finally {
      setBusy("");
    }
  };
  return { busy, error, send };
}

function StationRow({ station, place, count }: { station: StationView; place: number; count: number }) {
  const { busy, error, send } = useStationChange();
  const [name, setName] = useState(station.name);
  const [renaming, setRenaming] = useState(false);
  const url = `/api/staff/stations/${encodeURIComponent(station.id)}`;
  const outdoorCamera = station.kind === "shoot" && station.product === "outdoor";
  const fixed = station.kind === "checkin" || (station.kind === "shoot" && !outdoorCamera);
  // Who goes through it: both sessions, or one. Check-in and the cameras keep theirs.
  const canChooseSession = station.kind !== "checkin" && station.kind !== "shoot";
  // Check-in stays first, and nothing goes above it.
  const canUp = place > 1;
  const canDown = place > 0 && place < count - 1;

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (await send("name", url, "PATCH", { name })) setRenaming(false);
  };

  return (
    <li className="rounded-xl border-2 border-[var(--tasa-cream-deep)] bg-white p-2.5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--tasa-navy)] text-xs font-bold text-white">{place + 1}</span>
        <div className="min-w-0 flex-1">
          {renaming ? (
            <form className="flex gap-2" onSubmit={(e) => void rename(e)}>
              <label htmlFor={`station-${station.id}`} className="sr-only">
                Station name
              </label>
              <input id={`station-${station.id}`} value={name} maxLength={MAX_STATION_NAME} onChange={(e) => setName(e.target.value)} className={`${inputClass} !py-1.5 !text-sm`} autoFocus />
              <button type="submit" disabled={Boolean(busy) || !name.trim()} className={btn.small}>
                {busy === "name" ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setName(station.name);
                  setRenaming(false);
                }}
                className={btn.small}
              >
                Cancel
              </button>
            </form>
          ) : (
            <>
              <p className="truncate text-sm font-bold text-[var(--tasa-navy)]">{station.name}</p>
              <p className="text-[11px] leading-tight text-[var(--tasa-muted)]">
                {outdoorCamera ? "Camera for the outdoor session" : `${KIND_LABEL[station.kind]} · ${HINT[station.kind]}`}
                {station.product === "studio" && " · studio only"}
                {station.product === "outdoor" && !outdoorCamera && " · outdoor only"}
              </p>
            </>
          )}
        </div>
        {!renaming && (
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            <button type="button" aria-label={`Move ${station.name} up`} disabled={Boolean(busy) || !canUp} onClick={() => void send("up", url, "PATCH", { move: "up" })} className={btn.small}>
              ▲
            </button>
            <button type="button" aria-label={`Move ${station.name} down`} disabled={Boolean(busy) || !canDown} onClick={() => void send("down", url, "PATCH", { move: "down" })} className={btn.small}>
              ▼
            </button>
            <button type="button" disabled={Boolean(busy)} onClick={() => setRenaming(true)} className={btn.small}>
              Rename
            </button>
            {canChooseSession && (
              <select
                aria-label={`Who goes through ${station.name}`}
                value={station.product}
                disabled={Boolean(busy)}
                onChange={(e) => void send("session", url, "PATCH", { product: e.target.value })}
                className="rounded border border-[var(--tasa-navy)]/20 bg-white px-1.5 py-1 text-[11px] font-semibold text-[var(--tasa-navy)]"
              >
                <option value="">Both sessions</option>
                <option value="studio">Studio only</option>
                <option value="outdoor">Outdoor only</option>
              </select>
            )}
            {!fixed && (
              <button type="button" disabled={Boolean(busy)} onClick={() => void send("remove", url, "PATCH", { active: false })} className={btn.small}>
                {busy === "remove" ? "Removing…" : "Remove"}
              </button>
            )}
          </div>
        )}
      </div>
      {error && <p className="mt-1.5 text-xs text-[var(--tasa-red)]">{error}</p>}
    </li>
  );
}

function RemovedRow({ station, full }: { station: StationView; full: boolean }) {
  const { busy, error, send } = useStationChange();
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-2.5 py-1.5">
      <span className="min-w-0 flex-1 truncate text-sm text-[var(--tasa-muted)]">
        {station.name} <span className="text-[11px]">· {KIND_LABEL[station.kind]}</span>
      </span>
      <button type="button" disabled={Boolean(busy) || full} onClick={() => void send("back", `/api/staff/stations/${encodeURIComponent(station.id)}`, "PATCH", { active: true })} className={btn.small}>
        {busy ? "Bringing back…" : "Bring back"}
      </button>
      {error && <p className="w-full text-xs text-[var(--tasa-red)]">{error}</p>}
    </li>
  );
}

/** Where the team sets up the stations of the booth day: add, rename, reorder, remove. */
export function StationEditor({ stations, removed, onClose }: { stations: StationView[]; removed: StationView[]; onClose: () => void }) {
  const { busy, error, send } = useStationChange();
  const [name, setName] = useState("");
  const [after, setAfter] = useState("");
  const full = stations.length >= MAX_STATIONS;
  const last = stations[stations.length - 1]?.id ?? "";
  const place = stations.some((s) => s.id === after) ? after : last;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await send("add", "/api/staff/stations", "POST", { name, after: place })) setName("");
  };
  const hasOutdoorCamera = stations.some((s) => s.kind === "shoot" && s.product === "outdoor");
  const camera = stations.find((s) => s.kind === "shoot");
  const addOutdoorCamera = () => void send("outdoor", "/api/staff/stations", "POST", { name: "Outdoor photo", after: camera?.id, outdoor_camera: true });

  return (
    <Card className="mt-3 !p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>Set up the day</Eyebrow>
          <h2 className="text-lg font-bold text-[var(--tasa-navy)]">Stations</h2>
        </div>
        <button type="button" onClick={onClose} className={`${btn.ghost} !px-3 !py-1.5 !text-xs`}>
          Done
        </button>
      </div>
      <p className="mt-1 text-xs text-[var(--tasa-muted)]">
        Customers walk through these in order. A change shows at once on this board, on the public queue board and on every customer&apos;s pass. Best done before the booth opens.
      </p>

      <ol className="mt-3 space-y-2">
        {stations.map((s, i) => (
          <StationRow key={s.id} station={s} place={i} count={stations.length} />
        ))}
      </ol>

      <form onSubmit={(e) => void add(e)} className="mt-4 rounded-xl border-2 border-dashed border-[var(--tasa-navy)]/25 p-3">
        <p className="text-sm font-bold text-[var(--tasa-navy)]">Add a station</p>
        {full ? (
          <p className="mt-1 text-xs text-[var(--tasa-muted)]">There are {MAX_STATIONS} stations, which is the most there can be. Remove one first.</p>
        ) : (
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <div>
              <label htmlFor="station-new" className="sr-only">
                Name of the new station
              </label>
              <input id="station-new" value={name} maxLength={MAX_STATION_NAME} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gown fitting" className={inputClass} />
            </div>
            <div>
              <label htmlFor="station-after" className="sr-only">
                Where it goes
              </label>
              <select id="station-after" value={place} onChange={(e) => setAfter(e.target.value)} className={inputClass}>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    after {s.name}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" disabled={Boolean(busy) || !name.trim()} className={btn.navy}>
              {busy === "add" ? "Adding…" : "Add"}
            </button>
          </div>
        )}
        {!full && !hasOutdoorCamera && (
          <div className="mt-3 border-t border-[var(--tasa-cream-deep)] pt-3">
            <p className="text-xs text-[var(--tasa-muted)]">
              The outdoor session can have a camera of its own: outdoor customers then go there, and studio customers to {camera?.name ?? "the camera"}.
            </p>
            <button type="button" onClick={addOutdoorCamera} disabled={Boolean(busy)} className={`${btn.ghost} mt-2 !px-3 !py-1.5 !text-xs`}>
              {busy === "outdoor" ? "Adding…" : "Add a camera for the outdoor session"}
            </button>
          </div>
        )}
        {error && (
          <Notice tone="error" className="mt-2">
            {error}
          </Notice>
        )}
      </form>

      {removed.length > 0 && (
        <div className="mt-4">
          <Eyebrow>Removed</Eyebrow>
          <ul className="mt-1.5 space-y-1">
            {removed.map((s) => (
              <RemovedRow key={s.id} station={s} full={full} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
