import Link from "next/link";
import { Poster } from "@/components/Poster";
import { EarlyBirdNote } from "@/components/student/EarlyBirdNote";
import { SignOutButton } from "@/components/SignOutButton";
import { BrandHeader, Card, Eyebrow, Notice, Shell, btn } from "@/components/ui";
import { earlyBirdOf } from "@/lib/deposit";
import { baht } from "@/lib/labels";
import { depositWords, productsOnOffer } from "@/lib/products";
import { getViewer, pageSnapshot } from "@/lib/session";
import { myView, onlyFullPriceAhead, publicSettings } from "@/lib/view";

export const dynamic = "force-dynamic";

export default async function Home() {
  const viewer = await getViewer();
  const snap = await pageSnapshot();
  const settings = snap.settings;
  const now = Date.now();
  // Someone who has already paid reads what they get, not that they should pay.
  const early = viewer && !viewer.staffLogin ? myView(snap, viewer.email, now).early_bird : earlyBirdOf(settings, null, now);
  const s = publicSettings(settings);
  const products = productsOnOffer(settings);
  // When every day left costs the full price to book, nothing on this page talks of a deposit.
  const full = onlyFullPriceAhead(snap, now);
  const steps = [
    ["Sign in and register", "Use your Google account, then tell us where to send your photos."],
    ["Pick a time slot", products.length > 1 ? "Choose the studio or the outdoor session, then any free time on the booth days." : "Choose any free time on the booth days."],
    full
      ? ["Pay the full price to book", `Pay the session price and the add-ons you asked for by PromptPay, and upload your slip within ${s.hold_minutes} minutes. Paying keeps your time slot.`]
      : [`Pay the ${depositWords(products)} deposit`, `Scan the PromptPay QR and upload your slip within ${s.hold_minutes} minutes. The deposit keeps your time slot.`],
    ["Get your reference number", `We check your slip, then email you the number. At the booth, tell the staff the number or show your QR code${full ? "." : ", and pay the rest there."}`],
  ];
  const action = {
    href: viewer?.staffLogin ? "/staff" : viewer ? "/me" : "/signin",
    label: viewer?.staffLogin ? "Open the staff console" : viewer ? "Go to my booking" : s.registration_open ? "Sign in to register" : "Sign in",
  };
  return (
    <>
      <BrandHeader>{viewer && <SignOutButton />}</BrandHeader>
      <Shell>
        <div className="text-center">
          <Eyebrow>Graduation photo booth</Eyebrow>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-[var(--tasa-navy)] sm:text-5xl">
            TASA{" "}
            <span className="text-5xl text-[var(--tasa-red)] sm:text-6xl" style={{ fontFamily: "var(--font-script)" }}>
              Snap
            </span>{" "}
            Studio
          </h1>
          <p className="mx-auto mt-3 max-w-md text-[15px] text-[var(--tasa-muted)]">
            {full ? "Book your slot, pay for it, and walk in at your time. No queueing." : "Book your slot, pay a small deposit, and walk in at your time. No queueing."}
          </p>
        </div>

        {!s.registration_open && (
          <Notice tone="warn" className="mt-6">
            Registration is closed right now. If you already registered, you can still sign in to see your booking.
          </Notice>
        )}

        {/* The button comes before the poster so that nobody has to scroll past the poster to reach it. */}
        <Link href={action.href} className={`${btn.primary} mt-6 w-full`}>
          {action.label}
        </Link>

        {s.registration_open && <EarlyBirdNote early={early} className="mt-4" />}

        <Poster className="mt-6" />

        <Card className="mt-6">
          <div className="space-y-4">
            {products.map((p) => (
              <div key={p.id} className="flex items-end justify-between gap-4">
                <div>
                  <Eyebrow>{products.length > 1 ? p.name : "Base package"}</Eyebrow>
                  <p className="mt-1 text-sm text-[var(--tasa-ink)]">{p.description}</p>
                </div>
                <p className="whitespace-nowrap text-4xl font-extrabold tabular-nums text-[var(--tasa-red)]">{baht(p.price)}</p>
              </div>
            ))}
          </div>
          <ul className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--tasa-cream-deep)] pt-4 text-center text-xs text-[var(--tasa-muted)]">
            <li>
              <span className="block text-base font-bold text-[var(--tasa-navy)]">{baht(s.price_minimal_frame)}</span>Minimal frame
            </li>
            <li>
              <span className="block text-base font-bold text-[var(--tasa-navy)]">{baht(s.price_luxury_frame)}</span>Luxury frame
            </li>
            <li>
              <span className="block text-base font-bold text-[var(--tasa-navy)]">{baht(s.price_extra_print)}</span>Extra print
            </li>
          </ul>
          <Link href={action.href} className={`${btn.primary} mt-5 w-full`}>
            {action.label}
          </Link>
        </Card>

        <Card className="mt-4">
          <Eyebrow>How it works</Eyebrow>
          <ol className="mt-3 space-y-3">
            {steps.map(([title, text], i) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--tasa-navy)] text-sm font-bold text-[var(--tasa-gold)]">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--tasa-navy)]">{title}</p>
                  <p className="text-sm text-[var(--tasa-muted)]">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 border-t border-[var(--tasa-cream-deep)] pt-3 text-xs text-[var(--tasa-muted)]">
            {full ? "At the booth you pay only for anything you add." : "The deposit counts toward the package price."} If you arrive more than {s.late_minutes} minutes late, your slot may be given to
            someone else.
          </p>
          {settings.bag_open && (
            <p className="mt-2 text-xs text-[var(--tasa-muted)]">
              <strong className="text-[var(--tasa-navy)]">Only leaving bags?</strong> Sign in and register, then choose <strong>Bag drop-off</strong>:{" "}
              {baht(settings.bag_price)} a bag, any size.
            </p>
          )}
        </Card>

        <p className="mt-6 text-center text-xs text-[var(--tasa-muted)]">
          {s.contact && <>Questions? {s.contact} · </>}
          <Link href="/staff" className="underline">
            Staff
          </Link>
        </p>
      </Shell>
    </>
  );
}
