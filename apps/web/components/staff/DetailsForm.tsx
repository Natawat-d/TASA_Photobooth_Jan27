"use client";

import { useState, type FormEvent } from "react";
import { Label, PROGRAMS, Stepper } from "@/components/form";
import { Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

/** Staff edit a customer's details, or add a walk-in when no customer is given. */
export function DetailsForm({ customer: c, onClose, onSaved }: { customer?: StaffCustomer; onClose: () => void; onSaved?: (customer: StaffCustomer) => void }) {
  const { putCustomer, refresh } = useStaff();
  const key = c?.id ?? "new";
  const [name, setName] = useState(c?.name ?? "");
  const [studentId, setStudentId] = useState(c?.student_id ?? "");
  const [program, setProgram] = useState(c?.program ?? "");
  const [email, setEmail] = useState("");
  const [photoEmail, setPhotoEmail] = useState(c?.photo_email ?? "");
  const [whatsapp, setWhatsapp] = useState(c?.whatsapp ?? "");
  const [minimal, setMinimal] = useState(c?.minimal_frames ?? 0);
  const [luxury, setLuxury] = useState(c?.luxury_frames ?? 0);
  const [prints, setPrints] = useState(c?.extra_prints ?? 0);
  const [notes, setNotes] = useState(c?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const details = { name, student_id: studentId, program, photo_email: photoEmail, whatsapp, minimal_frames: minimal, luxury_frames: luxury, extra_prints: prints, notes };
    try {
      const out = c
        ? await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { details } })
        : await api<{ customer: StaffCustomer }>("/api/staff/customers", { method: "POST", body: { ...details, email } });
      putCustomer(out.customer);
      void refresh(true);
      onSaved?.(out.customer);
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  const addOns: [string, string, number, (n: number) => void][] = [
    ["minimal", "Minimal frames", minimal, setMinimal],
    ["luxury", "Luxury frames", luxury, setLuxury],
    ["prints", "Extra prints", prints, setPrints],
  ];

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border-2 border-[var(--tasa-navy)]/20 bg-white p-3">
      <div>
        <Label htmlFor={`${key}-name`}>Full name</Label>
        <input id={`${key}-name`} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} mt-1`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${key}-sid`}>Student ID</Label>
          <input id={`${key}-sid`} maxLength={40} value={studentId} onChange={(e) => setStudentId(e.target.value)} className={`${inputClass} mt-1`} />
        </div>
        <div>
          <Label htmlFor={`${key}-program`}>Program</Label>
          <select id={`${key}-program`} value={program} onChange={(e) => setProgram(e.target.value)} className={`${inputClass} mt-1`}>
            <option value="">—</option>
            {(program && !PROGRAMS.includes(program) ? [program, ...PROGRAMS] : PROGRAMS).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>
      {!c && (
        <div>
          <Label htmlFor={`${key}-email`} hint="Optional. If they later sign in with this Google account, they will see this booking.">
            Google account email
          </Label>
          <input id={`${key}-email`} type="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputClass} mt-1`} />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${key}-photo`}>Email for photos</Label>
          <input id={`${key}-photo`} type="email" required={Boolean(c)} maxLength={200} value={photoEmail} onChange={(e) => setPhotoEmail(e.target.value)} className={`${inputClass} mt-1`} />
        </div>
        <div>
          <Label htmlFor={`${key}-wa`}>WhatsApp</Label>
          <input id={`${key}-wa`} type="tel" maxLength={40} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className={`${inputClass} mt-1`} />
        </div>
      </div>
      <ul className="divide-y divide-[var(--tasa-cream-deep)]">
        {addOns.map(([id, label, value, set]) => (
          <li key={id} className="flex items-center justify-between gap-3 py-2">
            <label htmlFor={`${key}-${id}`} className="cursor-default text-sm font-medium">
              {label}
            </label>
            <Stepper id={`${key}-${id}`} value={value} onChange={set} />
          </li>
        ))}
      </ul>
      <div>
        <Label htmlFor={`${key}-notes`}>Notes</Label>
        <textarea id={`${key}-notes`} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputClass} mt-1`} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`${btn.navy} flex-1`}>
          {busy ? "Saving…" : c ? "Save details" : "Add customer"}
        </button>
        <button type="button" onClick={onClose} disabled={busy} className={btn.ghost}>
          Close
        </button>
      </div>
    </form>
  );
}
