import type { DefaultSession } from 'next-auth';
import { UserSettings } from './index';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      uniqueId: string;
      nickname?: string;
      settings?: UserSettings;
      isPremium?: boolean;
      isGuest?: boolean;
      /** Sunucuda hesaplanır: kök komutan veya veritabanındaki ek süper komutanlardan biri. */
      isSuper?: boolean;
    } & DefaultSession['user'];
    /** Kök dahil tüm süper komutan e-postaları (istemci `isSuper()` kayıt defteri için). */
    superCommanders?: string[];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    uid: string;
    uniqueId: string;
    nickname?: string;
    settings?: UserSettings;
    isGuest?: boolean;
    isPremium?: boolean;
  }
}
