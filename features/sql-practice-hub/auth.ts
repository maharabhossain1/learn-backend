import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';

import { env } from '@/config/env';

interface TokenResponse {
  token: string;
}

async function fetchToken(username: string, password: string): Promise<string | null> {
  const res = await fetch(`${env.SQL_PRACTICE_HUB_API_URL}/auth-token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as TokenResponse;
  return data.token;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: { username: {}, password: {} },
      async authorize(credentials) {
        const username = credentials?.username;
        const password = credentials?.password;
        if (typeof username !== 'string' || typeof password !== 'string') return null;

        const token = await fetchToken(username, password);
        if (!token) return null;

        return { id: username, name: username, token };
      },
    }),
  ],
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.apiToken = (user as { token: string }).token;
      }
      return token;
    },
    session({ session, token }) {
      session.user.token = token.apiToken as string;
      return session;
    },
  },
});
