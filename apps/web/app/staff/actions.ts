"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { signIn } from "@/auth";
import { safeNext } from "@/lib/safeNext";
import { STAFF_PROVIDER, clientKey, loginLimiter } from "@/lib/staffLogin";

/** `username` is handed back so the box keeps what was typed. The password never is. */
export type StaffLoginState = { error: string; username: string } | null;

/** Signs in with the shared staff username and password, then opens the staff page that was asked for. */
export async function staffLogin(_previous: StaffLoginState, form: FormData): Promise<StaffLoginState> {
  const next = safeNext(String(form.get("next") ?? ""));
  const redirectTo = next === "/staff" || next.startsWith("/staff/") || next.startsWith("/staff?") ? next : "/staff";
  const username = String(form.get("username") ?? "").slice(0, 100);
  try {
    await signIn(STAFF_PROVIDER, {
      username,
      password: String(form.get("password") ?? ""),
      redirectTo,
    });
  } catch (e) {
    if (e instanceof AuthError) {
      const blocked = loginLimiter.blocked(clientKey((await headers()).get("x-forwarded-for")));
      return { error: blocked ? "Too many wrong tries. Please wait 10 minutes, then try again." : "Wrong username or password.", username };
    }
    throw e; // a successful sign-in leaves through a redirect
  }
  return null;
}
