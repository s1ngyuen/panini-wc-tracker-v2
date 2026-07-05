import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { DrizzleAdapter } from '@auth/drizzle-adapter';
import { getDb } from '@/db';
import { users, accounts, sessions, verificationTokens } from '@/db/schema';

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: DrizzleAdapter(getDb(), {
    usersTable:             users,
    accountsTable:          accounts,
    sessionsTable:          sessions,
    verificationTokensTable: verificationTokens,
  }),
  // Explicit — NextAuth v5 silently defaults to "database" sessions the
  // moment an adapter is present, which costs a DB read on every
  // authenticated request. "jwt" avoids that. Only switch to "database" if
  // server-side session revocation becomes a real requirement.
  session: {
    strategy: 'jwt',
  },
  providers: [
    Google({
      clientId:     process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  pages: {
    signIn: '/',
  },
  callbacks: {
    // Under `strategy: 'jwt'`, the session callback receives `{ session, token }`,
    // not `{ session, user }` — `user` is only passed to the `jwt` callback, and
    // only on the initial sign-in. Persist the id onto the token there, then read
    // it back here on every subsequent request.
    jwt({ token, user }) {
      if (user?.id) {
        token.id = user.id;
      }
      return token;
    },
    session({ session, token }) {
      if (token?.id) {
        session.user.id = token.id;
      }
      return session;
    },
  },
});
