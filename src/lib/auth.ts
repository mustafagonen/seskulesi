import type { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { adminDb } from './firebase-admin';

// Site iki alan adından açılıyor (seskulesi.com ve seskulesi.netlify.app).
// NextAuth adresi sabit bir alan adından değil, isteğin geldiği alan adından
// alsın: yoksa giriş/çıkış yönlendirmeleri ve Google dönüşü diğer alan adına
// gider, çerez orada kalır ve bu taraftaki oturum düşer.
process.env.AUTH_TRUST_HOST ??= 'true';

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

const providers: NextAuthOptions['providers'] = [
  CredentialsProvider({
    id: 'guest',
    name: 'Guest',
    credentials: {
      nickname: { label: 'Nickname', type: 'text' },
    },
    async authorize(credentials) {
      const rawNick = credentials?.nickname?.trim();
      const nickname = rawNick && rawNick.length > 0 ? rawNick.slice(0, 24) : 'Misafir';
      const guestId = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      return {
        id: guestId,
        email: `${guestId}@guest.seskulesi.local`,
        name: nickname,
        image: null,
      };
    },
  }),
  CredentialsProvider({
    id: 'otp',
    name: 'OTP',
    credentials: {
      email: { label: 'Email', type: 'text' },
      code: { label: 'Code', type: 'text' },
    },
    async authorize(credentials) {
      if (!credentials?.email || !credentials?.code) return null;

      try {
        const otpRef = adminDb.collection('otp_codes').doc(credentials.email);
        const otpDoc = await otpRef.get();

        if (!otpDoc.exists) return null;

        const data = otpDoc.data();
        const now = new Date();

        // Check if code matches and not expired
        if (data?.code === credentials.code && data?.expiresAt.toDate() > now) {
          // Delete code after use
          await otpRef.delete();

          // Create or return user
          const userRef = adminDb.collection('users').where('email', '==', credentials.email);
          const userSnap = await userRef.get();

          if (!userSnap.empty) {
            const userData = userSnap.docs[0].data();
            return {
              id: userSnap.docs[0].id,
              email: userData.email,
              name: userData.displayName || '',
              image: userData.photoURL || null,
            };
          } else {
            // New user via email/otp
            const newUserRef = adminDb.collection('users').doc();
            const newUserData = {
              id: newUserRef.id,
              uid: newUserRef.id,
              email: credentials.email,
              displayName: credentials.email.split('@')[0],
              createdAt: new Date(),
              status: 'online',
            };
            await newUserRef.set(newUserData);
            return {
              id: newUserRef.id,
              email: credentials.email,
              name: newUserData.displayName,
              image: null,
            };
          }
        }
      } catch (error) {
        console.error('OTP authorize error:', error);
      }
      return null;
    },
  }),
];

if (googleClientId && googleClientSecret) {
  providers.push(
    GoogleProvider({
      clientId: googleClientId,
      clientSecret: googleClientSecret,
    })
  );
}

export const authOptions: NextAuthOptions = {
  providers,
  session: {
    strategy: 'jwt' as const,
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      // Guest handling
      if (user?.id?.startsWith('guest_') || token.uid?.startsWith('guest_')) {
        token.uid = user?.id || token.uid;
        token.nickname = user?.name || token.nickname || 'Misafir';
        token.isGuest = true;
        token.uniqueId = `GUEST#${Math.floor(1000 + Math.random() * 9000)}`;
        token.settings = { theme: 'dark', noiseSuppression: true, inputVolume: 100, outputVolume: 100, pushToTalk: false };
        return token;
      }

      // 1. Initial Sign-in or Refresh logic
      if (user || !token.nickname) {
        try {
          const { ensureUserProfile } = await import('./user-server');
          // If we have a token but no user, use token data for dummy user object
          const profile = await ensureUserProfile(user || {
            id: token.uid as string,
            email: token.email as string || '',
            name: token.name || ''
          });
          
          if (profile) {
              token.uid = profile.uid;
              token.uniqueId = profile.uniqueId;
              token.nickname = profile.nickname;
              token.settings = profile.settings;
              token.isPremium = profile.isPremium;
          }
        } catch (err) {
          console.error('[Auth] JWT Callback error:', err);
        }
      }

      // 2. Manual update trigger (from SetNicknameModal)
      if (trigger === 'update' && session) {
        if (session.nickname) token.nickname = session.nickname;
        if (session.settings) token.settings = session.settings;
        if (session.isPremium !== undefined) token.isPremium = session.isPremium;
      }

      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.uid as string;
        session.user.uniqueId = token.uniqueId as string;
        session.user.nickname = token.nickname as string | undefined;
        session.user.settings = token.settings;
        session.user.isPremium = token.isPremium;
        session.user.isGuest = token.isGuest;
      }

      // Süper komutan listesi veritabanından (önbellekli) — istemci `isSuper()`
      // kayıt defterini bu liste ile besler, sunucu tarafı da aynı anda tazelenir.
      try {
        const { loadSuperCommanders } = await import('./system-settings');
        const { isSuper } = await import('./roles');
        session.superCommanders = await loadSuperCommanders();
        if (session.user) session.user.isSuper = isSuper(session.user.email);
      } catch (err) {
        console.warn('[Auth] Süper komutan listesi yüklenemedi, kök hesapla devam:', err);
        const { SUPER_COMMANDER_EMAIL, isSuper } = await import('./roles');
        session.superCommanders = [SUPER_COMMANDER_EMAIL];
        if (session.user) session.user.isSuper = isSuper(session.user.email);
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
};
