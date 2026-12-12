"use client";

import { useActionState, useEffect, useState } from "react";
import { staffLogin, type StaffLoginState } from "@/app/staff/actions";
import { Notice, btn, inputClass } from "@/components/ui";

/** Username and password for the staff console. Comes back to the staff page that was opened. */
export function StaffPasswordForm() {
  const [state, action, pending] = useActionState<StaffLoginState, FormData>(staffLogin, null);
  const [next, setNext] = useState("/staff");
  useEffect(() => {
    setNext(window.location.pathname + window.location.search);
  }, []);

  return (
    <form action={action} className="mt-5 space-y-3 text-left">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="staff-username" className="block text-sm font-medium text-[var(--tasa-navy)]">
          Username
        </label>
        <input id="staff-username" name="username" type="text" required defaultValue={state?.username ?? ""} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={`${inputClass} mt-1`} />
      </div>
      <div>
        <label htmlFor="staff-password" className="block text-sm font-medium text-[var(--tasa-navy)]">
          Password
        </label>
        <input id="staff-password" name="password" type="password" required autoComplete="current-password" className={`${inputClass} mt-1`} />
      </div>
      {state?.error && (
        <Notice tone="error" className="text-left">
          {state.error}
        </Notice>
      )}
      <button type="submit" disabled={pending} className={`${btn.navy} w-full`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
