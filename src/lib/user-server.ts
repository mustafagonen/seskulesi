import { adminDb } from './firebase-admin';
import admin from 'firebase-admin';
import type { UserProfile, UserStatus, UserSettings } from '@/types';

/**
 * Generate a unique ID like "username#1234" (SERVER VERSION)
 */
export async function generateUniqueId(displayName: string): Promise<string> {
  const base = displayName.toLowerCase().replace(/\s+/g, '').slice(0, 15);

  if (!adminDb) {
    return `${base}#${Math.floor(Date.now() % 10000)}`;
  }

  let attempts = 0;
  while (attempts < 5) {
    const randomDigits = Math.floor(1000 + Math.random() * 9000).toString();
    const candidate = `${base}#${randomDigits}`;

    // adminDb call
    const snap = await adminDb.collection('users').where('uniqueId', '==', candidate).get();

    if (snap.empty) {
      return candidate;
    }
    attempts++;
  }

  return `${base}#${Math.floor(Date.now() % 10000)}`;
}

/**
 * Ensure a user has a profile in Firestore and return it (SERVER VERSION)
 */
export async function ensureUserProfile(user: { id: string; name?: string | null; email?: string | null; image?: string | null }): Promise<UserProfile> {
  if (user.id?.startsWith('guest_')) {
    const now = new Date();
    const mockTimestamp = {
      toDate: () => now,
      toMillis: () => now.getTime(),
      seconds: Math.floor(now.getTime() / 1000),
      nanoseconds: 0,
    };
    return {
      uid: user.id,
      displayName: user.name || 'Misafir',
      nickname: user.name || 'Misafir',
      email: user.email || '',
      photoURL: undefined,
      uniqueId: `GUEST#${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'online',
      createdAt: mockTimestamp,
      lastSeen: mockTimestamp,
      settings: {
        noiseSuppression: true,
        theme: 'dark',
        inputVolume: 100,
        outputVolume: 100,
        pushToTalk: false,
      },
      isPremium: false
    } as any;
  }

  if (!adminDb) {
    console.error('---------------------------------------------------------');
    console.error('[UserServer] !!! FIREBASE ADMIN SDK BAGLANTISI YOK !!!');
    console.error('[UserServer] .env dosyasindaki FIREBASE_PRIVATE_KEY vb. eksik olabilir.');
    console.error('[UserServer] BU DURUMDA NICKNAME KAYDEDILEMEZ VE HATIRLANAMAZ.');
    console.error('---------------------------------------------------------');
    // Return a mock profile if DB is not available
    const now = new Date();
    const mockTimestamp = {
      toDate: () => now,
      toMillis: () => now.getTime(),
      seconds: Math.floor(now.getTime() / 1000),
      nanoseconds: 0,
    };
    
    return {
      uid: user.id || 'unknown',
      displayName: user.name || 'İsimsiz',
      email: user.email || '',
      photoURL: user.image || undefined,
      uniqueId: `${(user.name || 'user').toLowerCase().replace(/\s+/g, '')}#0000`,
      status: 'online',
      createdAt: mockTimestamp,
      lastSeen: mockTimestamp,
      settings: {
        noiseSuppression: true,
        theme: 'dark',
        inputVolume: 100,
        outputVolume: 100,
        pushToTalk: false,
      },
      isPremium: false
    } as any;
  }

  try {
    // 1. Determine stable ID (Email is the most stable for cross-provider persistence)
    const stableId = user.email || user.id;
    const userRef = adminDb.collection('users').doc(stableId);
    
    console.log(`[UserServer] 🔍 CHECKING PROFILE FOR: ${stableId}`);
    
    const userSnap = await userRef.get();

    if (userSnap.exists) {
      const data = userSnap.data() as UserProfile;
      console.log(`[UserServer] ✅ NICKNAME FOUND: ${data.nickname || 'NONE (Awaiting Setup)'}`);
      
      await userRef.update({
        lastSeen: admin.firestore.FieldValue.serverTimestamp(),
        status: 'online'
      });
      return { ...data, uid: stableId };
    }

    // 2. Fallback search (In case of old IDs): Check if email exists in any doc
    if (user.email) {
      const emailQuery = await adminDb.collection('users').where('email', '==', user.email).limit(1).get();
      if (!emailQuery.empty) {
        const foundData = emailQuery.docs[0].data() as UserProfile;
        const foundId = emailQuery.docs[0].id;
        console.log(`[UserServer] ⚠️ FOUND BY OLD QUERY: ${foundId}. Mapping to stable ID: ${stableId}`);
        return { ...foundData, uid: foundId }; // Still using old ID if it's there
      }
    }

    // 3. New Profile Creation
    console.log(`[UserServer] 🆕 CREATING PROFILE: ${stableId}`);
    const uniqueId = await generateUniqueId(user.name || 'user');
    
    const defaultSettings: UserSettings = {
      noiseSuppression: true,
      theme: 'dark',
      inputVolume: 100,
      outputVolume: 100,
      pushToTalk: false,
    };

    const newProfile: any = {
      uid: stableId,
      displayName: user.name || 'İsimsiz',
      email: user.email || '',
      photoURL: user.image || undefined,
      uniqueId,
      status: 'online' as UserStatus,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      lastSeen: admin.firestore.FieldValue.serverTimestamp(),
      settings: defaultSettings,
      isPremium: false,
    };

    await userRef.set(newProfile);
    
    const createdDate = new Date();
    return {
      ...newProfile,
      createdAt: createdDate,
      lastSeen: createdDate,
    } as any;
  } catch (error) {
    console.error('[UserServer] ❌ ensureUserProfile Error:', error);
    throw error;
  }
}
