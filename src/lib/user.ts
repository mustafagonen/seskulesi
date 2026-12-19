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

function requireDb() {
  if (!db) throw new Error('Firestore is not configured.');
  return db;
}

const RESTRICTED_NICKNAMES = [
  'admin', 'staff', 'mod', 'moderator', 'support', 'seskulesi', 'system', 'owner',
  'antigravity', 'bot', 'official'
];

const PROFANITY_LIST = [
  'küfür1', 'küfür2' // User can expand this list
];

/**
 * Generate a unique ID like "username#1234"
 */
export async function generateUniqueId(displayName: string): Promise<string> {
  const firestore = requireDb();
  const base = displayName.toLowerCase().replace(/\s+/g, '').slice(0, 15);
  
  // Keep trying until we find a unique one (rare collisions with 4 digits)
  let attempts = 0;
  while (attempts < 5) {
    const randomDigits = Math.floor(1000 + Math.random() * 9000).toString();
    const candidate = `${base}#${randomDigits}`;
    
    const q = query(collection(firestore, 'users'), where('uniqueId', '==', candidate));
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
 * Validates a nickname according to community rules
 */
export function validateNickname(nickname: string): { isValid: boolean; error?: string } {
  const trimmed = nickname.trim();
  
  // 1. Empty Check
  if (!trimmed) {
    return { isValid: false, error: 'Takma ad boş olamaz.' };
  }

  // 2. Length Check (2-32)
  if (trimmed.length < 2 || trimmed.length > 32) {
    return { isValid: false, error: 'Takma ad 2 ile 32 karakter arasında olmalıdır.' };
  }

  // 3. Invisible Characters / Space spam
  // Remove zero-width spaces and other non-printing characters
  const clean = trimmed.replace(/[\u200B-\u200D\uFEFF]/g, '');
  if (clean !== trimmed) {
    return { isValid: false, error: 'Geçersiz (görünmeyen) karakterler tespit edildi.' };
  }

  // 4. Impersonation
  const lower = trimmed.toLowerCase();
  if (RESTRICTED_NICKNAMES.some(term => lower.includes(term))) {
    return { isValid: false, error: 'Bu takma ad sistem tarafından ayrılmıştır (Taklit yasaktır).' };
  }

  // 5. Profanity (basic)
  if (PROFANITY_LIST.some(term => lower.includes(term))) {
    return { isValid: false, error: 'Lütfen daha uygun bir takma ad seçin.' };
  }

  // 6. Special character spam (e.g. "!!!!!" or "____")
  if (/([^a-zA-Z0-9çğüşöıİ\s])\1{3,}/.test(trimmed)) {
    return { isValid: false, error: 'Çok fazla ardışık özel karakter kullanılamaz.' };
  }

  return { isValid: true };
}

/**
 * Check if a nickname is unique (not taken by another user)
 */
export async function isNicknameUnique(nickname: string, excludeUid?: string): Promise<boolean> {
  const firestore = requireDb();
  const nick = nickname.toLowerCase().trim();
  const q = query(collection(firestore, 'users'), where('nickname', '==', nick));
  const snap = await getDocs(q);
  
  if (snap.empty) return true;
  if (excludeUid && snap.docs[0].id === excludeUid) return true;
  
  return false;
}

/**
 * Update user nickname
 */
export async function updateUserNickname(uid: string, nickname: string): Promise<void> {
  const userRef = doc(requireDb(), 'users', uid);
  await setDoc(userRef, { 
    nickname: nickname.toLowerCase().trim(),
    updatedAt: serverTimestamp() 
  }, { merge: true });
}

/**
 * Update user status (online, away, dnd, spy/invisible)
 */
export async function updateUserStatus(uid: string, status: UserStatus): Promise<void> {
  const userRef = doc(requireDb(), 'users', uid);
  await setDoc(userRef, { 
    status,
    updatedAt: serverTimestamp() 
  }, { merge: true });
}

/**
 * Update user settings
 */
export async function updateUserSettings(uid: string, settings: Partial<UserSettings>): Promise<void> {
  const userRef = doc(requireDb(), 'users', uid);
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
  const firestore = requireDb();
  const userRef = doc(firestore, 'users', user.id);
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

  const newProfile = {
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
  };
}
