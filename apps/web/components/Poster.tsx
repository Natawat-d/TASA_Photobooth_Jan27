import Image from "next/image";
import poster from "@/public/poster.jpg";

// The poster on the home page. To change it, replace public/poster.jpg (a JPEG about 1,600 pixels wide) and
// rewrite POSTER_TEXT to say what the new poster says: it is read out to a person who cannot see the picture.
// The poster is a picture, so it does not follow the Settings tab: when a price changes, the poster needs redoing.
const POSTER_TEXT =
  "Poster: TASA Snap Studio, 16–17 December 2026, Room B101, AITCC. " +
  "Base package 299 THB: a 10-minute shoot, digital copies by email and 1 printed 6x4 photo. " +
  "Outdoor photoshoot 599 THB: a 20-minute session in front of AITCC, edited photos by email in 1–2 days. " +
  "Add-ons: minimal frame 60 THB, luxury frame 80 THB, extra 6x4 print 40 THB, photos not taken during the event 50 THB each. " +
  "Bag drop until 17:30: large 50 THB, small 30 THB. " +
  "Early bird: register on 14–15 December for 1 free printed photo.";

/** The event poster. Tapping it opens the full-size picture, where the small print can be zoomed. */
export function Poster({ className = "" }: { className?: string }) {
  return (
    <figure className={`mx-auto max-w-md ${className}`}>
      <a href={poster.src} className="block overflow-hidden rounded-2xl border-2 border-[var(--tasa-cream-deep)] bg-white shadow-sm">
        <Image src={poster} alt={POSTER_TEXT} sizes="(max-width: 480px) 100vw, 448px" placeholder="blur" preload fetchPriority="high" className="h-auto w-full" />
      </a>
      <figcaption className="mt-2 text-center text-xs text-[var(--tasa-muted)]">Tap the poster to see it full size.</figcaption>
    </figure>
  );
}
