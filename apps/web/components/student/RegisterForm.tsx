"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Label, PROGRAMS, Stepper } from "@/components/form";
import { Card, Eyebrow, Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { baht } from "@/lib/labels";
import type { MyView } from "@/lib/view";
import { Steps } from "./Steps";

export function RegisterForm({ view }: { view: MyView }) {
  const router = useRouter();
  const c = view.customer;
  const s = view.settings;
  const [name, setName] = useState(c?.name ?? "");
  const [studentId, setStudentId] = useState(c?.student_id ?? "");
  const [program, setProgram] = useState(c?.program || PROGRAMS[0]);
  const [photoEmail, setPhotoEmail] = useState(c?.photo_email ?? "");
  const [whatsapp, setWhatsapp] = useState(c?.whatsapp ?? "");
  const [minimal, setMinimal] = useState(c?.minimal_frames ?? 0);
  const [luxury, setLuxury] = useState(c?.luxury_frames ?? 0);
  const [prints, setPrints] = useState(c?.extra_prints ?? 0);
  const [notes, setNotes] = useState(c?.notes ?? "");
  const [consent, setConsent] = useState(Boolean(c));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const closed = !c && !s.registration_open;
  const extras = minimal * s.price_minimal_frame + luxury * s.price_luxury_frame + prints * s.price_extra_print;
  // What they can choose between when they pick a slot. Someone who already has a slot sees that product only.
  const products = view.booking || view.products.length === 0 ? [view.product] : view.products;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const saved = await api<MyView>("/api/register", {
        method: "POST",
        body: {
          name,
          student_id: studentId,
          program,
          photo_email: photoEmail,
          whatsapp,
          minimal_frames: minimal,
          luxury_frames: luxury,
          extra_prints: prints,
          notes,
          consent,
        },
      });
      router.push(saved.booking || !s.registration_open ? "/me" : "/book");
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  // A frame that has run out closes: the most they may choose is what they have plus what is still free.
  const addOns: [string, string, number, number, (n: number) => void, number | null][] = [
    ["minimal", "Minimal frame", s.price_minimal_frame, minimal, setMinimal, view.frames_left.minimal_frames],
    ["luxury", "Luxury frame", s.price_luxury_frame, luxury, setLuxury, view.frames_left.luxury_frames],
    ["prints", "Extra 6×4 print", s.price_extra_print, prints, setPrints, null],
  ];

  return (
    <form onSubmit={submit} noValidate={false}>
      {!c && <Steps current={1} />}
      <h1 className="text-2xl font-bold text-[var(--tasa-navy)]">{c ? "Your details" : "Register"}</h1>
      <p className="mt-1 text-sm text-[var(--tasa-muted)]">
        Signed in as <strong>{view.signed_in_as}</strong>
      </p>

      {closed && (
        <Notice tone="warn" className="mt-4">
          Registration is closed right now.{s.contact ? ` Please contact TASA: ${s.contact}` : ""}
        </Notice>
      )}

      <fieldset disabled={closed || busy} className="mt-4 space-y-4">
        <Card className="space-y-4">
          <Eyebrow>About you</Eyebrow>
          <div>
            <Label htmlFor="name">Full name</Label>
            <input id="name" required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} mt-1`} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="student-id">Student ID</Label>
              <input id="student-id" required maxLength={40} inputMode="numeric" value={studentId} onChange={(e) => setStudentId(e.target.value)} className={`${inputClass} mt-1`} />
            </div>
            <div>
              <Label htmlFor="program">Program</Label>
              <select id="program" value={program} onChange={(e) => setProgram(e.target.value)} className={`${inputClass} mt-1`}>
                {(PROGRAMS.includes(program) ? PROGRAMS : [program, ...PROGRAMS]).map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <Label htmlFor="photo-email" hint="Your digital photos are sent here. A personal (non-AIT) email is best, because it keeps working after you graduate.">
              Email for your photos
            </Label>
            <input id="photo-email" type="email" required maxLength={200} autoComplete="email" placeholder="you@gmail.com" value={photoEmail} onChange={(e) => setPhotoEmail(e.target.value)} className={`${inputClass} mt-1`} />
          </div>
          <div>
            <Label htmlFor="whatsapp" hint="Include the country code, e.g. +66812345678">
              WhatsApp number
            </Label>
            <input id="whatsapp" type="tel" required maxLength={40} autoComplete="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className={`${inputClass} mt-1`} />
          </div>
        </Card>

        <Card>
          {products.length === 1 ? (
            <>
              <Eyebrow>
                {products[0].id === "studio" ? "Base package" : products[0].name} · {baht(products[0].price)}
              </Eyebrow>
              <p className="mt-1 text-sm">{products[0].description}</p>
            </>
          ) : (
            <>
              <Eyebrow>Two kinds of session</Eyebrow>
              <ul className="mt-1 space-y-2">
                {products.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                    <span>
                      <strong className="block text-[var(--tasa-navy)]">{p.name}</strong>
                      {p.description}
                    </span>
                    <strong className="whitespace-nowrap tabular-nums text-[var(--tasa-red)]">{baht(p.price)}</strong>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-[var(--tasa-muted)]">You choose which one when you pick your time slot.</p>
            </>
          )}
          <Eyebrow className="mt-5">Add-ons (optional)</Eyebrow>
          <ul className="mt-1 divide-y divide-[var(--tasa-cream-deep)]">
            {addOns.map(([id, label, price, value, set, limit]) => (
              <li key={id} className="flex items-center justify-between gap-3 py-3">
                <label htmlFor={id} className="cursor-default">
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="text-xs text-[var(--tasa-muted)]">
                    {baht(price)} each
                    {limit === 0 ? (
                      <strong className="text-[var(--tasa-red)]"> · Sold out</strong>
                    ) : limit !== null && limit <= 5 ? (
                      <strong className="text-[var(--tasa-red)]"> · {limit} left</strong>
                    ) : null}
                  </span>
                </label>
                <Stepper id={id} value={value} onChange={set} max={limit === null ? 20 : Math.min(20, Math.max(limit, value))} />
              </li>
            ))}
          </ul>
          <div className="mt-2 space-y-3 rounded-xl bg-[var(--tasa-cream)] px-4 py-3 text-sm">
            {products.map((p) => (
              <div key={p.id}>
                <p className="flex justify-between font-bold text-[var(--tasa-navy)]">
                  <span>{products.length > 1 ? `Total with the ${p.name.toLowerCase()}` : "Total"}</span>
                  <span className="tabular-nums">{baht(p.price + extras)}</span>
                </p>
                <p className="mt-1 flex justify-between text-[var(--tasa-muted)]">
                  <span>{view.only_full_price ? "Paid to book a slot" : "Deposit to book a slot"}</span>
                  <span className="tabular-nums">{baht(view.only_full_price ? p.price + extras : p.deposit)}</span>
                </p>
                <p className="flex justify-between text-[var(--tasa-muted)]">
                  <span>Then at the booth</span>
                  <span className="tabular-nums">{baht(view.only_full_price ? 0 : Math.max(0, p.price + extras - p.deposit))}</span>
                </p>
              </div>
            ))}
            {view.full_price_days.length > 0 && !view.only_full_price && (
              <p className="text-xs text-[var(--tasa-muted)]">
                To book a slot on {view.full_price_days.join(" or ")} you pay the full price, the session and your add-ons, instead of the deposit.
              </p>
            )}
          </div>
        </Card>

        <Card className="space-y-4">
          <div>
            <Label htmlFor="notes" hint="E.g. accessibility needs, or a group you are shooting with.">
              Anything we should know? (optional)
            </Label>
            <textarea id="notes" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputClass} mt-1`} />
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--tasa-navy)]" />
            <span>
              I agree that TASA keeps these details and my payment slip to run the photo booth and to send me my photos.
            </span>
          </label>
        </Card>

        {error && <Notice tone="error">{error}</Notice>}

        <button type="submit" className={`${btn.primary} w-full`}>
          {busy ? "Saving…" : c ? "Save my details" : "Register and pick a slot"}
        </button>
        {!view.booking && (
          <p className="text-center text-xs text-[var(--tasa-muted)]">
            Registering does not keep a time slot. Next, pick one and pay {view.only_full_price ? "the full price" : "the deposit"} to keep it.
          </p>
        )}
      </fieldset>
    </form>
  );
}
