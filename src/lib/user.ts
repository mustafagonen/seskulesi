import { db } from './firebase';
import { 
  doc, 
  getDoc, 
  setDoc, 
  serverTimestamp, 
  collection, 
  query, 
  where, 
  getDocs,
  Timestamp
} from 'firebase/firestore';
import type { UserProfile, UserStatus, UserSettings } from '@/types';

/**
 * Generate a unique ID like "username#1234"
 */
export async function generateUniqueId(displayName: string): Promise<string> {
  const base = displayName.toLowerCase().replace(/\s+/g, '').slice(0, 15);
  
  // Keep trying until we find a unique one (rare collisions with 4 digits)
  let attempts = 0;
  while (attempts < 5) {
    const randomDigits = Math.floor(1000 + Math.random() * 9000).toString();
    const candidate = `${base}#${randomDigits}`;
    
    const q = query(collection(db, 'users'), where('uniqueId', '==', candidate));
    const snap = await getDocs(q);
    
    if (snap.empty) {
      return candidate;
    }
    attempts++;
  }
  
  // Fallback if somehow many collisions (highly unlikely)
  return `${base}#${Math.floor(Date.now() % 10000)}`;
}

/**
 * Check if a nickname is unique (not taken by another user)
 */
export async function isNicknameUnique(nickname: string, excludeUid?: string): Promise<boolean> {
  const nick = nickname.toLowerCase().trim();
  const q = query(collection(db, 'users'), where('nickname', '==', nick));
  const snap = await getDocs(q);
  
  if (snap.empty) return true;
  if (excludeUid && snap.docs[0].id === excludeUid) return true;
  
  return false;
}

/**
 * Update user nickname
 */
export async function updateUserNickname(uid: string, nickname: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  await setDoc(userRef, { 
    nickname: nickname.toLowerCase().trim(),
    updatedAt: serverTimestamp() 
  }, { merge: true });
}

/**
 * Update user settings
 */
export async function updateUserSettings(uid: string, settings: Partial<UserSettings>): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);
  
  if (!snap.exists()) return;
  
  const currentData = snap.data() as UserProfile;
  const newSettings = { ...currentData.settings, ...settings };
  
  await setDoc(userRef, { 
    settings: newSettings,
    updatedAt: serverTimestamp() 
  }, { merge: true });
}

/**
 * Ensure a user has a profile in Firestore and return it
 */
export async function ensureUserProfile(user: { id: string; name?: string | null; email?: string | null; image?: string | null }): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.id);
  const userSnap = await getDoc(userRef);

  if (userSnap.exists()) {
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
    createdAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
    settings: defaultSettings,
  };

  await setDoc(userRef, newProfile);
  
  // Return a version compatible with the UserProfile interface for immediate use
  return {
    ...newProfile,
    createdAt: Timestamp.now(),
    lastSeen: Timestamp.now(),
  } as UserProfile;
}
