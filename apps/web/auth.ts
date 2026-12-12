import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { devLoginEnabled, googleSignInConfigured } from "@/lib/env";

const providers: NextAuthConfig["providers"] = [];

// Google sign-in is switched on by setting AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.
if (googleSignInConfigured()) {
  providers.push(Google({ authorization: { params: { prompt: "select_account" } } }));
}

// Typing any email to sign in: for testing on a developer's machine only.
if (devLoginEnabled()) {
  providers.push(
    Credentials({
      id: "dev-email",
      name: "Email (testing only)",
      credentials: { email: { label: "Email", type: "email" } },
      authorize(credentials) {
        const email = String(credentials?.email ?? "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
        return { id: email, email, name: email.split("@")[0] };
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 30 },
  pages: { signIn: "/signin", error: "/signin" },
  trustHost: true,
  callbacks: {
    signIn({ account, profile }) {
      // Only a Google account whose email Google has verified may sign in.
      if (account?.provider === "google") return Boolean(profile?.email && profile.email_verified);
      return true;
    },
  },
});
