import NextAuth, { DefaultSession } from 'next-auth';

// Session type'ına id ekle
declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
    } & DefaultSession['user'];
  }
}
