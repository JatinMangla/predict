import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

const DEFAULT_EMAIL = "jatinmangla123@gmail.com";

/**
 * The only account permitted to use this application.
 * Kept in an env var so it can be rotated without a code change; an unset or
 * blank value falls back to the owner's address.
 */
const ALLOWED_EMAIL = (process.env.ALLOWED_EMAIL?.trim() || DEFAULT_EMAIL).toLowerCase();

/** A signed-out visitor has no email and is never allowed */
export function isAllowedEmail(email: string | null | undefined): boolean {
  const e = (email ?? "").trim().toLowerCase();
  return e !== "" && e === ALLOWED_EMAIL;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  trustHost: true,
  callbacks: {
    // Hard allowlist: any other Google account is rejected at sign-in.
    signIn({ user }) {
      return isAllowedEmail(user.email);
    },
    // Used by middleware to gate every route. API callers get a plain 401:
    // a redirect to the login page would look like a successful response.
    authorized({ auth: session, request }) {
      if (isAllowedEmail(session?.user?.email)) return true;
      if (request.nextUrl.pathname.startsWith("/api/")) {
        return Response.json({ error: "signed-out" }, { status: 401 });
      }
      return false;
    },
  },
});
