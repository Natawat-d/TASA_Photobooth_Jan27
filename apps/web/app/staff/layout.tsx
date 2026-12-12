import type { Metadata } from "next";
import { SignOutButton } from "@/components/SignOutButton";
import { StaffDataProvider } from "@/components/staff/StaffData";
import { StaffNav } from "@/components/staff/StaffNav";
import { StaffPasswordForm } from "@/components/staff/StaffPasswordForm";
import { StaffSignIn } from "@/components/staff/StaffSignIn";
import { BrandHeader, Card, Eyebrow, Shell } from "@/components/ui";
import { getViewer, isStaff } from "@/lib/session";
import { staffLoginConfig } from "@/lib/staffLogin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "TASA Snap Studio — Staff" };

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const passwordLogin = Boolean(staffLoginConfig());

  if (!viewer) {
    return (
      <>
        <BrandHeader />
        <Shell>
          <Card className="mx-auto mt-6 max-w-sm text-center">
            <Eyebrow>Staff console</Eyebrow>
            <h1 className="mt-1 text-xl font-bold text-[var(--tasa-navy)]">Sign in to continue</h1>
            {passwordLogin ? (
              <>
                <p className="mt-1 text-sm text-[var(--tasa-muted)]">Use the staff username and password.</p>
                <StaffPasswordForm />
                <p className="mt-5 border-t border-dashed border-[var(--tasa-cream-deep)] pt-4 text-sm text-[var(--tasa-muted)]">
                  Or use a Google account that is listed in the Staff tab of the sheet.
                </p>
                <StaffSignIn label="Sign in with Google" quiet />
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-[var(--tasa-muted)]">Use the Google account that is listed in the Staff tab of the sheet.</p>
                <StaffSignIn />
              </>
            )}
          </Card>
        </Shell>
      </>
    );
  }

  if (!(await isStaff(viewer))) {
    return (
      <>
        <BrandHeader>
          <SignOutButton />
        </BrandHeader>
        <Shell>
          <Card className="mx-auto mt-6 max-w-sm text-center">
            <Eyebrow>Staff console</Eyebrow>
            <h1 className="mt-1 text-xl font-bold text-[var(--tasa-navy)]">This area is for TASA staff</h1>
            <p className="mt-2 text-sm text-[var(--tasa-muted)]">
              You are signed in as <strong>{viewer.email}</strong>, which is not on the staff list. To get access, ask a TASA lead to add this
              email to the Staff tab of the sheet{passwordLogin ? ", or sign out and use the staff username and password" : ""}.
            </p>
            <a href="/me" className="mt-4 inline-block text-sm font-semibold text-[var(--tasa-navy)] underline">
              Go to my booking
            </a>
          </Card>
        </Shell>
      </>
    );
  }

  return (
    <>
      <BrandHeader wide>
        <span className="hidden max-w-[14rem] truncate text-xs text-white/60 sm:inline">{viewer.email}</span>
        <SignOutButton />
      </BrandHeader>
      <StaffDataProvider>
        <StaffNav />
        <Shell wide>{children}</Shell>
      </StaffDataProvider>
    </>
  );
}
