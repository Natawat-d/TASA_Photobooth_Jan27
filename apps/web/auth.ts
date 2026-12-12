import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { devLoginEnabled, googleSignInConfigured } from "@/lib/env";
import { STAFF_PROVIDER, checkStaffLogin, clientKey, loginLimiter, staffLoginConfig, staffLoginFingerprint } from "@/lib/staffLogin";

declare module "next-auth" {
  interface Session {
    /** Present only in a session made with the staff username and password. See lib/staffLogin.ts. */
    staffKey?: string;
  }
}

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

// The shared staff username and password: on when STAFF_USER and STAFF_PASSWORD are set.
if (staffLoginConfig()) {
  providers.push(
    Credentials({
      id: STAFF_PROVIDER,
      name: "Staff username and password",
      credentials: { username: { label: "Username" }, password: { label: "Password", type: "password" } },
      async authorize(credentials, request) {
        const from = clientKey(request.headers.get("x-forwarded-for"));
        if (loginLimiter.blocked(from)) return null;
        const config = staffLoginConfig();
        if (!config || !checkStaffLogin(config, credentials?.username, credentials?.password)) {
          loginLimiter.fail(from);
          await new Promise((resolve) => setTimeout(resolve, 400)); // every wrong try costs time
          return null;
        }
        loginLimiter.reset(from);
        return { id: `${STAFF_PROVIDER}:${config.user}`, name: config.user };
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
    jwt({ token, account }) {
      // `account` is there only at the moment of signing in.
      if (account) {
        const config = account.provider === STAFF_PROVIDER ? staffLoginConfig() : null;
        if (config) token.staffKey = staffLoginFingerprint(config);
        else delete token.staffKey;
      }
      return token;
    },
    session({ session, token }) {
      session.staffKey = typeof token.staffKey === "string" ? token.staffKey : undefined;
      return session;
    },
  },
});
