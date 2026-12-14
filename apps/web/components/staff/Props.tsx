"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { ChoicePicture } from "@/components/booth/ChoicePicker";
import { Card, Eyebrow, Notice, Pill, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { CHOICE_KINDS, KIND_LABEL, MAX_CHOICES, onShowNote } from "@/lib/choices";
import { CHOICE_PICTURE, shrinkToJpeg } from "@/lib/shrink";
import type { ChoiceKind } from "@/lib/types";
import type { ChoiceView } from "@/lib/view";
import { useStaff } from "./StaffData";

/** Opens the file chooser and hands back the chosen picture, made small. */
function PictureButton({ label, disabled, onPicked, onError }: { label: string; disabled?: boolean; onPicked: (dataUrl: string) => void; onError: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so the same file can be chosen again
    if (!file) return;
    setReading(true);
    try {
      onPicked(await shrinkToJpeg(file, CHOICE_PICTURE));
    } catch (e) {
      onError(messageOf(e));
    } finally {
      setReading(false);
    }
  };
  return (
    <>
      <input ref={input} type="file" accept="image/*" onChange={(e) => void choose(e)} className="sr-only" tabIndex={-1} aria-hidden />
      <button type="button" disabled={disabled || reading} onClick={() => input.current?.click()} className={btn.small}>
        {reading ? "Reading…" : label}
      </button>
    </>
  );
}

function ChoiceRow({ choice }: { choice: ChoiceView }) {
  const { refresh } = useStaff();
  const [name, setName] = useState(choice.name);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const change = async (body: { name?: string; active?: boolean; image?: string }) => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/staff/choices/${encodeURIComponent(choice.id)}`, { method: "PATCH", body });
      await refresh(true);
      setRenaming(false);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`rounded-xl border-2 border-[var(--tasa-cream-deep)] bg-white p-2.5 ${choice.active ? "" : "opacity-70"}`}>
      <div className="flex items-center gap-3">
        <ChoicePicture choice={choice} className="h-16 w-16 shrink-0 rounded-lg text-2xl" />
        <div className="min-w-0 flex-1">
          {renaming ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void change({ name });
              }}
            >
              <label htmlFor={`name-${choice.id}`} className="sr-only">
                Name
              </label>
              <input id={`name-${choice.id}`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={`${inputClass} !py-1.5 !text-sm`} autoFocus />
              <button type="submit" disabled={busy || !name.trim()} className={btn.small}>
                Save
              </button>
            </form>
          ) : (
            <p className="truncate font-semibold text-[var(--tasa-navy)]">{choice.name}</p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {!choice.active && <Pill tone="muted">Hidden</Pill>}
            {!choice.image && <span className="text-[11px] text-[var(--tasa-muted)]">No picture yet</span>}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setName(choice.name);
            setRenaming((r) => !r);
          }}
          className={btn.small}
        >
          {renaming ? "Cancel" : "Rename"}
        </button>
        <PictureButton label={choice.image ? "Change picture" : "Add picture"} disabled={busy} onPicked={(image) => void change({ image })} onError={setError} />
        <button type="button" disabled={busy} onClick={() => void change({ active: !choice.active })} className={btn.small}>
          {choice.active ? "Hide" : "Show again"}
        </button>
        {busy && <span className="self-center text-[11px] text-[var(--tasa-muted)]">Saving…</span>}
      </div>
      {error && <p className="mt-1 text-xs text-[var(--tasa-red)]">{error}</p>}
    </li>
  );
}

function AddChoice({ full }: { full: boolean }) {
  const { refresh } = useStaff();
  const [kind, setKind] = useState<ChoiceKind>("prop");
  const [name, setName] = useState("");
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");

  const add = async () => {
    setBusy(true);
    setError("");
    setAdded("");
    try {
      await api("/api/staff/choices", { method: "POST", body: { kind, name, ...(image ? { image } : {}) } });
      await refresh(true);
      setAdded(`${KIND_LABEL[kind].one} "${name.trim()}" added.`);
      setName("");
      setImage("");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mt-3">
      <Eyebrow>Add a prop or a pose</Eyebrow>
      <form
        className="mt-2 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div role="radiogroup" aria-label="What it is" className="flex gap-2">
          {CHOICE_KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`${kind === k ? btn.navy : btn.ghost} flex-1 !py-2`}>
              {KIND_LABEL[k].one}
            </button>
          ))}
        </div>
        <div>
          <label htmlFor="choice-name" className="text-sm font-semibold text-[var(--tasa-navy)]">
            Name
          </label>
          <input id="choice-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={kind === "prop" ? "e.g. Graduation cap" : "e.g. Jump"} className={`${inputClass} mt-1`} />
        </div>
        <div className="flex items-center gap-3">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="The picture chosen" className="h-20 w-20 rounded-lg border-2 border-[var(--tasa-cream-deep)] object-cover" />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-lg border-2 border-dashed border-[var(--tasa-navy)]/20 text-center text-[10px] text-[var(--tasa-muted)]">No picture</span>
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap gap-1.5">
              <PictureButton label={image ? "Choose another" : "Choose a picture"} disabled={busy} onPicked={setImage} onError={setError} />
              {image && (
                <button type="button" onClick={() => setImage("")} className={btn.small}>
                  Remove
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--tasa-muted)]">Optional. Any photo works; it is made small before it is saved.</p>
          </div>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {added && <Notice tone="ok">{added}</Notice>}
        {full && <Notice tone="warn">There are already {MAX_CHOICES} props and poses. Rename or reuse one instead of adding more.</Notice>}
        <button type="submit" disabled={busy || full || !name.trim()} className={`${btn.primary} w-full`}>
          {busy ? "Saving…" : `Add this ${KIND_LABEL[kind].one.toLowerCase()}`}
        </button>
      </form>
    </Card>
  );
}

/** Where staff set up the props and poses customers choose from at station 2. */
export function Props() {
  const { data } = useStaff();
  if (!data) return <p className="py-10 text-center text-sm text-[var(--tasa-muted)]">Loading…</p>;
  const shown = data.choices.filter((c) => c.active).length;

  return (
    <>
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Props & poses</h1>
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">
        What customers can choose at the props table, or on their own pass. {onShowNote(shown, data.stations.find((s) => s.kind === "choose")?.name ?? null)}
      </p>

      <AddChoice full={data.choices.length >= MAX_CHOICES} />

      {CHOICE_KINDS.map((kind) => {
        const list = data.choices.filter((c) => c.kind === kind);
        return (
          <section key={kind} className="mt-5" aria-label={KIND_LABEL[kind].many}>
            <h2 className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--tasa-muted)]">
              {KIND_LABEL[kind].many} · {list.length}
            </h2>
            {list.length === 0 ? (
              <p className="mt-2 rounded-2xl border-2 border-dashed border-[var(--tasa-cream-deep)] bg-white px-4 py-6 text-center text-sm text-[var(--tasa-muted)]">
                No {KIND_LABEL[kind].many.toLowerCase()} yet.
              </p>
            ) : (
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {list.map((c) => (
                  <ChoiceRow key={c.id} choice={c} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <p className="mt-5 text-xs text-[var(--tasa-muted)]">
        A hidden prop or pose is no longer offered, but stays on the customers who already chose it. New ones are listed last; to change the order, change the numbers in the sort column of the
        Choices tab.
      </p>
    </>
  );
}
