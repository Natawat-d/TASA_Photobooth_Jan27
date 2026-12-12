import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { SignOutButton } from "@/components/SignOutButton";
import { MyStatus } from "@/components/student/MyStatus";
import { BrandHeader, Shell, btn } from "@/components/ui";
import { siteOrigin } from "@/lib/origin";
import { getViewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { myView } from "@/lib/view";

export const dynamic = "force-dynamic";

export default async function Me() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?callbackUrl=/me");
  if (viewer.staffLogin) redirect("/staff"); // the staff login has no booking of its own
  const snap = await loadSnapshot();
  const view = myView(snap, viewer.email, Date.now());
  if (!view.customer) redirect("/register");

  // Staff scan this code with a phone camera: it opens the customer in the staff console.
  const qr = await QRCode.toDataURL(`${await siteOrigin()}/staff?pass=${view.customer.pass_code}`, {
    margin: 1,
    width: 400,
    color: { dark: "#1B2D5B", light: "#FFFFFF" },
  });

  return (
    <>
      <BrandHeader>
        {snap.staff.has(viewer.email) && (
          <a href="/staff" className={btn.header}>
            Staff
          </a>
        )}
        <SignOutButton />
      </BrandHeader>
      <Shell>
        <MyStatus initial={view} qr={qr} />
      </Shell>
    </>
  );
}
