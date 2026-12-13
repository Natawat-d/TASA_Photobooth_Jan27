import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { PassLive } from "@/components/student/PassLive";
import { BrandHeader, Shell } from "@/components/ui";
import { siteOrigin } from "@/lib/origin";
import { pageSnapshot } from "@/lib/session";
import { passView } from "@/lib/view";

export const dynamic = "force-dynamic";

/** The booth pass. Whoever has the link can open it, so it shows no contact details. */
export default async function Pass({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const pass = passView(await pageSnapshot(), code, Date.now());
  if (!pass) notFound();
  const qr = await QRCode.toDataURL(`${await siteOrigin()}/staff?pass=${encodeURIComponent(code)}`, {
    margin: 1,
    width: 480,
    color: { dark: "#1B2D5B", light: "#FFFFFF" },
  });
  return (
    <>
      <BrandHeader />
      <Shell>
        <PassLive code={code} initial={pass} qr={qr} />
      </Shell>
    </>
  );
}
