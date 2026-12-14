import { Eyebrow } from "@/components/ui";

/** The reference number of a paid booking, big enough to read out or show across a desk. */
export function RefNumber({ value }: { value: string }) {
  return (
    <div className="text-center">
      <Eyebrow>Your reference number</Eyebrow>
      <p className="mt-1 whitespace-nowrap text-3xl font-extrabold tabular-nums tracking-wide text-[var(--tasa-navy)]">{value}</p>
    </div>
  );
}
