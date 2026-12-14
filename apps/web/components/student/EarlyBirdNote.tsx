import type { EarlyBird } from "@/lib/deposit";

/** What the Early Bird offer means for this person now. Nothing when it is over, or not on. */
export function EarlyBirdNote({ early, className = "" }: { early: EarlyBird; className?: string }) {
  if (!early.offer || early.state === "none") return null;
  return (
    <p className={`rounded-lg border-l-4 border-[var(--tasa-gold)] bg-[var(--tasa-gold-soft)]/60 px-3 py-2 text-sm text-[var(--tasa-navy)] ${className}`}>
      <strong>
        <span aria-hidden>★</span> Early Bird:
      </strong>{" "}
      {early.state === "open" && (
        <>
          pay your deposit by <strong>{early.until}</strong> and get {early.offer}. Registering alone does not count.
        </>
      )}
      {early.state === "waiting" && <>your slip came in time. Once it is accepted, you get {early.offer}.</>}
      {early.state === "yes" && <>you get {early.offer}.</>}
    </p>
  );
}
