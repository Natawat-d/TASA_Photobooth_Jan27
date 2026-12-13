import { phoneLinks } from "@/lib/staffList";

/**
 * The number a customer gave, as a link that phones it and a link that opens WhatsApp (only
 * when the country code is known). When the box holds something that is not a phone number
 * (a LINE ID, a note) it is shown as text.
 */
export function PhoneLinks({ number }: { number: string }) {
  const typed = (number ?? "").trim();
  if (!typed) return null;
  const links = phoneLinks(typed);
  if (!links) return <span>{typed}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <a href={links.tel} className="font-semibold text-[var(--tasa-navy)] underline" aria-label={`Phone ${typed}`}>
        ☎ {typed}
      </a>
      {links.whatsapp && (
        <a href={links.whatsapp} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline">
          WhatsApp
        </a>
      )}
    </span>
  );
}
