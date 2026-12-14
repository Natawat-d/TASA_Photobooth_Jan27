import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { OrderPayForm } from "@/components/student/OrderPayForm";
import { BrandHeader, Shell } from "@/components/ui";
import { getViewer, pageSnapshot } from "@/lib/session";
import { myView } from "@/lib/view";

export const dynamic = "force-dynamic";

/** Paying the rest of the order staff saved at the booth. */
export default async function PayOrder() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?callbackUrl=/pay/order");
  if (viewer.staffLogin) redirect("/staff"); // the staff login has no booking of its own
  const view = myView(await pageSnapshot(), viewer.email, Date.now());
  if (!view.customer) redirect("/register");
  const pay = view.payment;
  if (!pay?.saved || (pay.owed <= 0 && pay.slip !== "waiting")) redirect("/me");
  return (
    <>
      <BrandHeader>
        <SignOutButton />
      </BrandHeader>
      <Shell>
        <OrderPayForm view={view} />
      </Shell>
    </>
  );
}
