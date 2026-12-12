"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Something went wrong</h1>
      <p className="mt-2 text-sm text-[var(--tasa-muted)]">
        The page could not be loaded. Please try again in a few seconds. If it keeps happening, tell the TASA team.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-lg bg-[var(--tasa-navy)] px-4 py-2.5 text-sm font-semibold uppercase tracking-wider text-white"
      >
        Try again
      </button>
    </main>
  );
}
