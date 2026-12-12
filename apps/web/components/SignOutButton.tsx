import { signOut } from "@/auth";
import { btn } from "./ui";

export function SignOutButton() {
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/" });
      }}
    >
      <button type="submit" className={btn.header}>
        Sign out
      </button>
    </form>
  );
}
