import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { BrandHeader, Card, Eyebrow, Notice, Shell, btn, inputClass } from "@/components/ui";
import { devLoginEnabled, googleSignInConfigured } from "@/lib/env";
import { getViewer } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Only paths on this site may be used as the place to go after signing in. */
function safeNext(value: string | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/me";
  return value;
}

const ERRORS: Record<string, string> = {
  AccessDenied: "That Google account could not be used. Please try another one.",
  CredentialsSignin: "Please enter a valid email address.",
  Configuration: "Sign-in is not set up correctly. Please tell the TASA team.",
};

export default async function SignIn({ searchParams }: { searchParams: Promise<{ callbackUrl?: string; error?: string }> }) {
  const { callbackUrl, error } = await searchParams;
  const next = safeNext(callbackUrl);
  if (await getViewer()) redirect(next);

  const google = googleSignInConfigured();
  const dev = devLoginEnabled();

  async function withGoogle() {
    "use server";
    await signIn("google", { redirectTo: next });
  }

  async function withEmail(form: FormData) {
    "use server";
    try {
      await signIn("dev-email", { email: String(form.get("email") ?? ""), redirectTo: next });
    } catch (e) {
      if (e instanceof AuthError) redirect(`/signin?error=${e.type}&callbackUrl=${encodeURIComponent(next)}`);
      throw e;
    }
  }

  return (
    <>
      <BrandHeader />
      <Shell>
        <Card className="mx-auto mt-6 max-w-sm text-center">
          <Eyebrow>Sign in</Eyebrow>
          <h1 className="mt-1 text-xl font-bold text-[var(--tasa-navy)]">Use your Google account</h1>
          <p className="mt-1 text-sm text-[var(--tasa-muted)]">We use it only to know which booking is yours.</p>

          {error && (
            <Notice tone="error" className="mt-4 text-left">
              {ERRORS[error] ?? "Sign-in did not work. Please try again."}
            </Notice>
          )}

          {google ? (
            <form action={withGoogle} className="mt-5">
              <button type="submit" className={`${btn.navy} w-full gap-2`}>
                <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs font-bold text-[var(--tasa-navy)]">
                  G
                </span>
                Sign in with Google
              </button>
            </form>
          ) : (
            <Notice tone="warn" className="mt-5 text-left">
              Google sign-in has not been switched on yet. Please check back soon.
            </Notice>
          )}

          {dev && (
            <form action={withEmail} className="mt-6 border-t border-dashed border-[var(--tasa-cream-deep)] pt-4 text-left">
              <Eyebrow>Testing only — not available on the live site</Eyebrow>
              <label htmlFor="dev-email" className="mt-2 block text-sm font-medium text-[var(--tasa-navy)]">
                Sign in as any email
              </label>
              <input id="dev-email" name="email" type="email" required placeholder="student@example.com" className={`${inputClass} mt-1`} />
              <button type="submit" className={`${btn.ghost} mt-2 w-full`}>
                Sign in for testing
              </button>
            </form>
          )}
        </Card>
      </Shell>
    </>
  );
}
