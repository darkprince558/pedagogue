import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

export const authEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET && process.env.AUTH_SECRET);

// JWT sessions: no auth tables needed; saved sessions are keyed by the Google account id.
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: authEnabled ? [Google] : [],
  session: { strategy: "jwt" },
  trustHost: true,
  callbacks: {
    jwt({ token, account, profile }) {
      if (account && profile?.sub) token.uid = `google:${profile.sub}`;
      return token;
    },
    session({ session, token }) {
      if (session.user && token.uid) (session.user as { id?: string }).id = token.uid as string;
      return session;
    },
  },
});

export type CurrentUser = { id: string; name: string | null; email: string | null; image: string | null };

export async function currentUser(): Promise<CurrentUser | null> {
  if (!authEnabled) return null;
  const s = await auth();
  const u = s?.user as { id?: string; name?: string | null; email?: string | null; image?: string | null } | undefined;
  if (!u?.id) return null;
  return { id: u.id, name: u.name ?? null, email: u.email ?? null, image: u.image ?? null };
}
