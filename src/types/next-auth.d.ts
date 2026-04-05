import NextAuth, { DefaultSession } from 'next-auth';
import { UserSettings } from './index';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      uniqueId: string;
      nickname?: string;
      settings?: UserSettings;
    } & DefaultSession['user'];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    uid: string;
    uniqueId: string;
    nickname?: string;
    settings?: UserSettings;
  }
}
