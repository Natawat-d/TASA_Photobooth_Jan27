import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { PassLive } from "@/components/student/PassLive";
import { BrandHeader, Shell } from "@/components/ui";
import { staffLink } from "@/lib/deposit";
import { siteOrigin } from "@/lib/origin";
import { pageSnapshot } from "@/lib/session";
import { passView } from "@/lib/view";

export const dynamic = "force-dynamic";

/** The booth pass. Whoever has the link can open it, so it shows no contact details. */
export default async function Pass({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const pass = passView(await pageSnapshot(), code, Date.now());
  if (!pass) notFound();
  const qr = await QRCode.toDataURL(staffLink(await siteOrigin(), code, pass.booking?.ref_no ?? ""), {
    margin: 1,
    width: 480,
    color: { dark: "#1B2D5B", light: "#FFFFFF" },
  });
  return (
    <>
      <BrandHeader />
      <Shell>
        <div className="mx-auto mb-3 max-w-sm">
          {/* Back to the booking page with their details; it asks them to sign in if they are not. */}
          <Link href="/me" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--tasa-navy)] underline underline-offset-2">
            <span aria-hidden>←</span> Back to my booking
          </Link>
        </div>
        <PassLive code={code} initial={pass} qr={qr} />
      </Shell>
    </>
  );
}
