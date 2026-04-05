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
  if (!adminDb) {
    // Return a mock profile if DB is not available
    const now = new Date();
    const mockTimestamp = {
      toDate: () => now,
      toMillis: () => now.getTime(),
      seconds: Math.floor(now.getTime() / 1000),
      nanoseconds: 0,
    };
    
    return {
      uid: user.id,
      displayName: user.name || 'İsimsiz',
      email: user.email || '',
      photoURL: user.image || undefined,
      uniqueId: `${user.name?.toLowerCase().replace(/\s+/g, '')}#0000`,
      status: 'online',
      createdAt: mockTimestamp,
      lastSeen: mockTimestamp,
      settings: {
        noiseSuppression: true,
        theme: 'dark',
        inputVolume: 100,
        outputVolume: 100,
        pushToTalk: false,
      }
    } as any;
  }

  const userRef = adminDb.collection('users').doc(user.id);
  const userSnap = await userRef.get();

  if (userSnap.exists) {
    return userSnap.data() as UserProfile;
  }

  // Create new profile
  const uniqueId = await generateUniqueId(user.name || 'user');
  
  const defaultSettings: UserSettings = {
    noiseSuppression: true,
    theme: 'dark',
    inputVolume: 100,
    outputVolume: 100,
    pushToTalk: false,
  };

  const newProfile: any = {
    uid: user.id,
    displayName: user.name || 'İsimsiz',
    email: user.email || '',
    photoURL: user.image || undefined,
    uniqueId,
    status: 'online' as UserStatus,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    lastSeen: admin.firestore.FieldValue.serverTimestamp(),
    settings: defaultSettings,
  };

  await userRef.set(newProfile);
  
  const createdDate = new Date();
  return {
    ...newProfile,
    createdAt: createdDate,
    lastSeen: createdDate,
  } as any;
}
