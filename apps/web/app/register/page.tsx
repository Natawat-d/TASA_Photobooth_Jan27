import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { RegisterForm } from "@/components/student/RegisterForm";
import { BrandHeader, Shell } from "@/components/ui";
import { getViewer } from "@/lib/session";
import { loadSnapshot } from "@/lib/store";
import { myView } from "@/lib/view";

export const dynamic = "force-dynamic";

export default async function Register() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?callbackUrl=/register");
  if (viewer.staffLogin) redirect("/staff"); // the staff login has no booking of its own
  const view = myView(await loadSnapshot(), viewer.email, Date.now());
  return (
    <>
      <BrandHeader>
        <SignOutButton />
      </BrandHeader>
      <Shell>
        <RegisterForm view={view} />
      </Shell>
    </>
  );
}
