import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { SlotPicker } from "@/components/student/SlotPicker";
import { BrandHeader, Shell } from "@/components/ui";
import { getViewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { myView, slotsView } from "@/lib/view";

export const dynamic = "force-dynamic";

export default async function Book() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?callbackUrl=/book");
  if (viewer.staffLogin) redirect("/staff"); // the staff login has no booking of its own
  const snap = await loadSnapshot();
  const now = Date.now();
  const view = myView(snap, viewer.email, now);
  if (!view.customer) redirect("/register");
  // Once a slot is confirmed (or the booth day has started for them) it cannot be changed here.
  const open = view.status === "registered" || view.status === "slot_held" || view.status === "slip_submitted" || view.status === "slip_rejected";
  if (!open || !view.settings.registration_open) redirect("/me");
  return (
    <>
      <BrandHeader>
        <SignOutButton />
      </BrandHeader>
      <Shell>
        <SlotPicker initial={slotsView(snap, view.customer.id, now)} view={view} />
      </Shell>
    </>
  );
}
