import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { PayForm } from "@/components/student/PayForm";
import { BrandHeader, Shell } from "@/components/ui";
import { getViewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { myView } from "@/lib/view";

export const dynamic = "force-dynamic";

export default async function Pay() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?callbackUrl=/pay");
  if (viewer.staffLogin) redirect("/staff"); // the staff login has no booking of its own
  const view = myView(await loadSnapshot(), viewer.email, Date.now());
  if (!view.customer) redirect("/register");
  if (!view.booking) redirect(view.status === "registered" ? "/book" : "/me");
  if (view.booking.status === "confirmed") redirect("/me");
  return (
    <>
      <BrandHeader>
        <SignOutButton />
      </BrandHeader>
      <Shell>
        <PayForm view={view} />
      </Shell>
    </>
  );
}
