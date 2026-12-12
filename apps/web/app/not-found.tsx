export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-xl font-bold text-[var(--tasa-navy)]">Page not found</h1>
      <p className="mt-2 text-sm text-[var(--tasa-muted)]">This link is not valid or has expired.</p>
      <a href="/" className="mt-6 inline-block rounded-lg bg-[var(--tasa-navy)] px-4 py-2.5 text-sm font-semibold uppercase tracking-wider text-white">
        Go to the start
      </a>
    </main>
  );
}
