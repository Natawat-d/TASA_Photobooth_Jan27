"use client";

import { useState } from "react";
import { Card, Eyebrow, Notice, Pill, SlipKindBadge, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { bagCount, type BagStage } from "@/lib/bags";
import { baht } from "@/lib/labels";
import { BAG_PICTURE, shrinkToJpeg } from "@/lib/shrink";
import { formatDateTime } from "@/lib/time";
import type { StaffBag } from "@/lib/view";
import { CopyButton } from "./CopyButton";
import { PhoneLinks } from "./PhoneLinks";
import { SlipImage } from "./SlipDecision";
import { useStaff } from "./StaffData";

const REASONS = ["The amount is not the amount owed.", "The slip cannot be read.", "This is not a payment slip.", "The payment went to a different account."];

/** The sections of the tab, in the order the desk works through them. */
const SECTIONS: { title: string; stages: BagStage[]; hint: string }[] = [
  { title: "Slips to check", stages: ["waiting"], hint: "Approve the slip and the drop-off gets its number." },
  { title: "Not paid yet", stages: ["requested", "rejected"], hint: "Waiting for their slip, or take cash here." },
  { title: "Paid — bags not here yet", stages: ["paid"], hint: "Write the number on a tag, put it on the bags, take a picture of them if you can, then press Bags left." },
  { title: "Bags we hold", stages: ["held"], hint: "Check the number before you give bags back." },
];

/**
 * The bag drop-off desk: check slips, take cash, note when bags are left and when they are
 * given back. Each drop-off gets its number (BG-001) when it is paid.
 */
export function Bags() {
  const { data } = useStaff();
  const [find, setFind] = useState("");
  const [showDone, setShowDone] = useState(false);
  if (!data) return <p className="text-sm text-[var(--tasa-muted)]">Loading…</p>;
  const s = data.settings;
  const q = find.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const shown = data.bags.filter(
    (b) => !q || b.name.toLowerCase().includes(q) || b.ref_no.toLowerCase().includes(q) || (digits.length >= 3 && b.phone.replace(/\D/g, "").includes(digits)),
  );
  const held = data.bags.filter((b) => b.stage === "held").reduce((n, b) => n + b.bags, 0);
  const done = shown.filter((b) => b.stage === "returned" || b.stage === "cancelled");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--tasa-navy)]">Bag drop-off</h1>
          <p className="text-sm text-[var(--tasa-muted)]">
            {baht(s.bag_price)} a bag, any size · {s.bag_open ? "open to customers" : "closed: customers cannot ask now (Settings tab, bag_open)"}
          </p>
        </div>
        <p className="text-sm font-semibold text-[var(--tasa-navy)]">
          Holding {held} bag{held === 1 ? "" : "s"} now
        </p>
      </div>
      <Notice tone="warn">⚠ {s.bag_disclaimer} Customers agree to this before they ask; tell them again at the desk.</Notice>
      <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a name, a number (BG-004) or a phone number" className={inputClass} aria-label="Find a bag drop-off" />

      {SECTIONS.map((sec) => {
        const list = shown.filter((b) => sec.stages.includes(b.stage)).reverse(); // oldest first: first come, first served
        if (list.length === 0) return null;
        return (
          <section key={sec.title}>
            <Eyebrow>
              {sec.title} ({list.length})
            </Eyebrow>
            <p className="mb-2 text-xs text-[var(--tasa-muted)]">{sec.hint}</p>
            <div className="grid gap-3 md:grid-cols-2">
              {list.map((b) => (
                <BagCard key={b.bag_id} bag={b} />
              ))}
            </div>
          </section>
        );
      })}
      {shown.every((b) => b.stage === "returned" || b.stage === "cancelled") && (
        <p className="text-sm text-[var(--tasa-muted)]">{q ? "Nothing open matches." : "No bags to look after right now. Customers ask from their booking page."}</p>
      )}

      {done.length > 0 && (
        <section>
          <button type="button" onClick={() => setShowDone(!showDone)} className="text-sm font-semibold text-[var(--tasa-navy)] underline">
            {showDone ? "Hide" : "Show"} given back and cancelled ({done.length})
          </button>
          {showDone && (
            <ul className="mt-2 divide-y divide-[var(--tasa-cream-deep)] rounded-lg border border-[var(--tasa-cream-deep)] bg-white text-sm">
              {done.map((b) => (
                <li key={b.bag_id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span>
                    <strong className="tabular-nums">{b.ref_no || "—"}</strong> {b.name} · {bagCount(b)} · {baht(b.total)}
                    {b.photo_id && (
                      <>
                        {" · "}
                        <a href={`/api/staff/slips/${encodeURIComponent(b.photo_id)}`} target="_blank" rel="noreferrer" className="underline">
                          picture
                        </a>
                      </>
                    )}
                    {b.test && " · test"}
                  </span>
                  <span className="text-[var(--tasa-muted)]">
                    {b.stage === "returned" ? `Given back ${formatDateTime(b.returned_at)}` : `Cancelled ${formatDateTime(b.cancelled_at)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * A button that opens the camera (or the picture library) and hands back the picture, made
 * small enough to keep in the sheet.
 */
function TakePicture({ id, label, disabled, onPicked, onError }: { id: string; label: string; disabled: boolean; onPicked: (jpeg: string) => void; onError: (message: string) => void }) {
  return (
    <label htmlFor={id} className={`${btn.ghost} cursor-pointer ${disabled ? "pointer-events-none opacity-50" : ""}`}>
      📷 {label}
      <input
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        disabled={disabled}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same picture can be chosen again
          if (!file) return;
          try {
            onPicked(await shrinkToJpeg(file, BAG_PICTURE));
          } catch (err) {
            onError(messageOf(err));
          }
        }}
      />
    </label>
  );
}

/** One drop-off and what can be done with it now. `mark` labels it "Bag drop-off" (on the Slips tab, among the other slips). */
export function BagCard({ bag: b, mark = false }: { bag: StaffBag; mark?: boolean }) {
  const { refresh } = useStaff();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState<"" | "reject" | "cancel">("");
  const [reason, setReason] = useState(REASONS[0]);
  // The picture taken before pressing "Bags left with us", not sent yet.
  const [photo, setPhoto] = useState("");

  const act = async (body: Record<string, string>) => {
    setBusy(body.action);
    setError("");
    try {
      await api(`/api/staff/bags/${encodeURIComponent(b.bag_id)}`, { method: "PATCH", body });
      setAsking("");
      setPhoto("");
      await refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  const stageLine: Record<BagStage, string> = {
    requested: "Not paid yet",
    waiting: `Slip sent ${formatDateTime(b.slip_at)}`,
    rejected: `Slip rejected: ${b.reason}`,
    paid: `Paid${b.method === "cash" ? " in cash" : " by PromptPay"} ${formatDateTime(b.decided_at)}`,
    held: `Left ${formatDateTime(b.dropped_at)}`,
    returned: `Given back ${formatDateTime(b.returned_at)}`,
    cancelled: `Cancelled ${formatDateTime(b.cancelled_at)}`,
  };

  return (
    <Card className={b.stage === "waiting" ? "border-[var(--tasa-gold)]" : ""}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            {mark && <SlipKindBadge kind="bag" />}
            {b.ref_no && <span className="text-2xl font-extrabold tabular-nums tracking-wide text-[var(--tasa-navy)]">{b.ref_no}</span>}
            <span className="truncate font-bold text-[var(--tasa-navy)]">{b.name}</span>
            <CopyButton value={b.name} label="Copy name" />
            {b.test && <Pill tone="muted">Test</Pill>}
          </p>
          <p className="mt-0.5 text-sm">
            <PhoneLinks number={b.phone} />
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-bold tabular-nums text-[var(--tasa-navy)]">{bagCount(b)}</p>
          <p className="text-sm tabular-nums text-[var(--tasa-muted)]">{baht(b.total)}</p>
        </div>
      </div>
      <p className="mt-1 text-xs text-[var(--tasa-muted)]">
        {stageLine[b.stage]}
        {b.stage === "held" && b.decided_at ? ` · paid${b.method === "cash" ? " in cash" : " by PromptPay"}` : ""}
      </p>

      {b.stage === "waiting" && b.slip_id && <SlipImage slipId={b.slip_id} className="mt-2 max-h-64" />}
      {b.stage === "held" && b.photo_id && <SlipImage key={b.photo_id} slipId={b.photo_id} alt={`The bags of ${b.ref_no}`} className="mt-2 max-h-48" />}
      {b.stage === "paid" && asking === "" && (
        <div className="mt-3 rounded-lg border-2 border-dashed border-[var(--tasa-cream-deep)] p-2 text-center">
          {photo ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt="The picture of the bags, not saved yet" className="mx-auto max-h-48 rounded-lg" />
              <p className="mt-1 text-xs text-[var(--tasa-muted)]">Saved when you press Bags left with us.</p>
            </>
          ) : (
            <p className="mb-2 text-xs text-[var(--tasa-muted)]">If you can, take a picture of the bags with the tag on them.</p>
          )}
          <div className="mt-2 flex justify-center gap-2">
            <TakePicture id={`bag-photo-${b.bag_id}`} label={photo ? "Take it again" : "Take a picture"} disabled={Boolean(busy)} onPicked={setPhoto} onError={setError} />
            {photo && (
              <button type="button" onClick={() => setPhoto("")} disabled={Boolean(busy)} className={btn.ghost}>
                No picture
              </button>
            )}
          </div>
        </div>
      )}

      {asking === "reject" && (
        <div className="mt-2 space-y-2">
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} aria-label="Why the slip is rejected">
            {REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <button type="button" onClick={() => void act({ action: "reject", slip_id: b.slip_id, reason })} disabled={Boolean(busy)} className={`${btn.primary} flex-1`}>
              {busy === "reject" ? "Saving…" : "Reject the slip"}
            </button>
            <button type="button" onClick={() => setAsking("")} className={btn.ghost}>
              Back
            </button>
          </div>
        </div>
      )}
      {asking === "cancel" && (
        <Notice tone="warn" className="mt-2">
          <p>
            Cancel {b.ref_no || "this drop-off"} for {b.name}?{b.stage === "paid" || b.stage === "held" ? " The money is not given back by the site: give it back by hand." : ""}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void act({ action: "cancel" })} disabled={Boolean(busy)} className={`${btn.primary} flex-1`}>
              {busy === "cancel" ? "Cancelling…" : "Yes, cancel"}
            </button>
            <button type="button" onClick={() => setAsking("")} className={btn.ghost}>
              Keep it
            </button>
          </div>
        </Notice>
      )}

      {asking === "" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {b.stage === "waiting" && (
            <>
              <button type="button" onClick={() => void act({ action: "approve", slip_id: b.slip_id })} disabled={Boolean(busy)} className={`${btn.navy} flex-1`}>
                {busy === "approve" ? "Saving…" : `Approve ${baht(b.total)}`}
              </button>
              <button type="button" onClick={() => setAsking("reject")} disabled={Boolean(busy)} className={btn.ghost}>
                Reject…
              </button>
            </>
          )}
          {(b.stage === "requested" || b.stage === "rejected" || b.stage === "waiting") && (
            <button type="button" onClick={() => void act({ action: "cash" })} disabled={Boolean(busy)} className={b.stage === "waiting" ? btn.ghost : `${btn.navy} flex-1`}>
              {busy === "cash" ? "Saving…" : `Took ${baht(b.total)} cash`}
            </button>
          )}
          {b.stage === "paid" && (
            <button type="button" onClick={() => void act(photo ? { action: "received", photo } : { action: "received" })} disabled={Boolean(busy)} className={`${btn.navy} flex-1`}>
              {busy === "received" ? "Saving…" : photo ? "Bags left with us (with the picture)" : "Bags left with us"}
            </button>
          )}
          {b.stage === "held" && (
            <>
              <button type="button" onClick={() => void act({ action: "returned" })} disabled={Boolean(busy)} className={`${btn.primary} flex-1`}>
                {busy === "returned" ? "Saving…" : `Given back to ${b.name.split(" ")[0] || "them"}`}
              </button>
              <TakePicture
                id={`bag-photo-${b.bag_id}`}
                label={busy === "photo" ? "Saving…" : b.photo_id ? "Change picture" : "Add a picture"}
                disabled={Boolean(busy)}
                onPicked={(jpeg) => void act({ action: "photo", photo: jpeg })}
                onError={setError}
              />
            </>
          )}
          <button type="button" onClick={() => setAsking("cancel")} disabled={Boolean(busy)} className={btn.ghost}>
            Cancel…
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-xs font-semibold text-[var(--tasa-red)]">{error}</p>}
    </Card>
  );
}
