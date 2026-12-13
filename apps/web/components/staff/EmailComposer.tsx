"use client";

import { useCallback, useEffect, useState } from "react";
import { Notice, btn, inputClass } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { formatDateTime } from "@/lib/time";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

const PLACEHOLDER = "[GG drive link]";

type Draft = {
  folder: { name: string; link: string } | null;
  problem: string;
  draft: { to: string; subject: string; body: string };
};

/** The photo-link email: drafted automatically, reviewed by staff, then sent. */
export function EmailComposer({ customer: c, onClose }: { customer: StaffCustomer; onClose: () => void }) {
  const { putCustomer, refresh } = useStaff();
  const [to, setTo] = useState([c.photo_email, c.email].filter(Boolean).join(", "));
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [detect, setDetect] = useState<{ state: "loading" | "found" | "none" | "problem"; text: string }>({ state: "loading", text: "" });
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [marking, setMarking] = useState(false);
  const [askUnmark, setAskUnmark] = useState(false);

  const load = useCallback(
    async (fresh: boolean) => {
      setDetect({ state: "loading", text: "" });
      try {
        const d = await api<Draft>(`/api/staff/drive-folder?customer_id=${encodeURIComponent(c.id)}${fresh ? "&fresh=1" : ""}`);
        if (!fresh) {
          setTo(d.draft.to);
          setSubject(d.draft.subject);
          setBody(d.draft.body);
        } else if (d.folder) {
          const link = d.folder.link;
          setBody((prev) => (prev.includes(PLACEHOLDER) ? prev.split(PLACEHOLDER).join(link) : prev));
        }
        setLoaded(true);
        if (d.folder) setDetect({ state: "found", text: d.folder.name });
        else if (d.problem) setDetect({ state: "problem", text: d.problem });
        else setDetect({ state: "none", text: "" });
      } catch (e) {
        setDetect({ state: "problem", text: messageOf(e) });
      }
    },
    [c.id],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const linkMissing = body.includes(PLACEHOLDER);

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const out = await api<{ sent: boolean; dry_run: boolean; customer: StaffCustomer }>("/api/staff/email", {
        method: "POST",
        body: { customer_id: c.id, to, subject, body },
      });
      putCustomer(out.customer);
      void refresh(true);
      setResult(out.sent ? `Sent to ${to}.` : `Not sent: the site is in email test mode. It would go to ${to}.`);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSending(false);
    }
  };

  /** For photos that went out some other way than this email, or a mark set by mistake. */
  const mark = async (sent: boolean) => {
    setMarking(true);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { photos_sent: sent } });
      putCustomer(out.customer);
      void refresh(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setMarking(false);
      setAskUnmark(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border-2 border-[var(--tasa-navy)]/20 bg-white p-3">
      {c.photo_email_sent_at && (
        <Notice tone="warn" className="mb-3">
          The photos were marked as sent on {formatDateTime(c.photo_email_sent_at)}
          {c.photo_email_sent_by ? ` by ${c.photo_email_sent_by}` : ""}.{" "}
          {askUnmark ? (
            <span className="mt-1 block">
              This removes the note of who sent them and when.{" "}
              <button type="button" onClick={() => void mark(false)} disabled={marking || sending} className="font-semibold text-[var(--tasa-red)] underline disabled:opacity-50">
                {marking ? "Saving…" : "Yes, mark as not sent"}
              </button>{" "}
              <button type="button" onClick={() => setAskUnmark(false)} disabled={marking} className="font-semibold text-[var(--tasa-navy)] underline disabled:opacity-50">
                Keep it
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setAskUnmark(true)} disabled={marking || sending} className="font-semibold text-[var(--tasa-navy)] underline disabled:opacity-50">
              Mark as not sent
            </button>
          )}
        </Notice>
      )}

      <div className="mb-3 text-xs">
        {detect.state === "loading" && <span className="text-[var(--tasa-muted)]">Looking for this customer&apos;s Drive folder…</span>}
        {detect.state === "found" && (
          <span className="font-medium text-emerald-700">
            ✓ Drive folder found: “{detect.text}”. Check it is the right person before sending.
          </span>
        )}
        {detect.state === "none" && <span className="text-[var(--tasa-red)]">No Drive folder is named like this customer yet. Paste the link yourself, or create the folder and look again.</span>}
        {detect.state === "problem" && <span className="text-[var(--tasa-red)]">{detect.text}</span>}
        {detect.state !== "loading" && (
          <button type="button" onClick={() => void load(true)} className="ml-2 font-semibold text-[var(--tasa-navy)] underline">
            Look again
          </button>
        )}
      </div>

      <label htmlFor={`${c.id}-to`} className="text-sm font-semibold text-[var(--tasa-navy)]">
        To
      </label>
      <input id={`${c.id}-to`} type="email" multiple value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1`} />
      <p className="mt-1 text-[11px] text-[var(--tasa-muted)]">Goes to the photo email and the sign-in email. Separate addresses with a comma.</p>
      <label htmlFor={`${c.id}-subject`} className="mt-3 block text-sm font-semibold text-[var(--tasa-navy)]">
        Subject
      </label>
      <input id={`${c.id}-subject`} value={subject} onChange={(e) => setSubject(e.target.value)} className={`${inputClass} mt-1`} />
      <label htmlFor={`${c.id}-body`} className="mt-3 block text-sm font-semibold text-[var(--tasa-navy)]">
        Message
      </label>
      <textarea id={`${c.id}-body`} rows={10} value={body} onChange={(e) => setBody(e.target.value)} className={`${inputClass} mt-1 font-mono text-[13px]`} />

      {loaded && linkMissing && <p className="mt-1 text-[11px] text-[var(--tasa-red)]">⚠ The placeholder {PLACEHOLDER} is still in the message. Replace it with the Drive link before sending.</p>}
      {error && (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      )}
      {result && (
        <Notice tone="ok" className="mt-2">
          {result}
        </Notice>
      )}

      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => void send()} disabled={!loaded || sending || linkMissing || Boolean(result)} className={`${btn.primary} flex-1`}>
          {sending ? "Sending…" : result ? "Done ✓" : "Send email"}
        </button>
        <button type="button" onClick={onClose} disabled={sending} className={btn.ghost}>
          Close
        </button>
      </div>

      {/* Only for someone whose shoot is over: before that there are no photos to have sent. */}
      {c.status === "done" && !c.photo_email_sent_at && !result && (
        <p className="mt-3 border-t border-dashed border-[var(--tasa-cream-deep)] pt-2 text-xs text-[var(--tasa-muted)]">
          Sent the photos another way?{" "}
          <button type="button" onClick={() => void mark(true)} disabled={marking || sending} className="font-semibold text-[var(--tasa-navy)] underline disabled:opacity-50">
            {marking ? "Saving…" : "Mark as sent"}
          </button>
        </p>
      )}
    </div>
  );
}
