import NextAuth from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { adminDb } from './firebase-admin';

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

const providers: any[] = [
  CredentialsProvider({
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

export const authOptions = {
  providers,
  session: { strategy: 'jwt' as const },
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
    async jwt({ token, user, trigger, session }: { token: any; user?: any; trigger?: string; session?: any }) {
      if (user) {
        token.uid = user.id;
        // İlk girişte veya JWT yenilendiğinde Firestore profilini kontrol et
        const { ensureUserProfile } = await import('./user-server');
        const profile = await ensureUserProfile(user);
        token.uniqueId = profile.uniqueId;
        token.nickname = profile.nickname;
        token.settings = profile.settings;
      }
      if (trigger === 'update') {
        if (session?.nickname) token.nickname = session.nickname;
        if (session?.settings) token.settings = session.settings;
      }
      return token;
    },
    async session({ session, token }: { session: any; token: any }) {
      if (token && session.user) {
        session.user.id = token.uid as string;
        session.user.uniqueId = token.uniqueId as string;
        session.user.nickname = token.nickname as string | undefined;
        session.user.settings = token.settings;
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
};
