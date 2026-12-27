import { initializeApp, getApps, getApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, initializeFirestore, memoryLocalCache, memoryLruGarbageCollector } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

// Modül seviyesinde çökme olmaması için daha kapsamlı kontrol
const isConfigValid = !!firebaseConfig.apiKey && !!firebaseConfig.projectId;

let firebaseApp: FirebaseApp | null = null;
try {
  if (getApps().length > 0) {
    firebaseApp = getApp();
  } else if (isConfigValid) {
    firebaseApp = initializeApp(firebaseConfig);
  }
} catch (error) {
  console.error('Firebase Initialization Error:', error);
}

/**
 * Bırakılan dinleyicinin belgeleri bellekte tutulur. Sayfalar arasında gidip gelirken
 * (30 dk içinde) aynı sorgu baştan değil, yalnızca değişen belgeler kadar okuma harcar.
 */
function openFirestore(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, { localCache: memoryLocalCache({ garbageCollector: memoryLruGarbageCollector() }) });
  } catch {
    // Zaten açılmış (geliştirmede modül yeniden yüklenince).
    return getFirestore(app);
  }
}

const auth = firebaseApp ? getAuth(firebaseApp) : null;
const db = firebaseApp ? openFirestore(firebaseApp) : null;

export { firebaseApp as app, auth, db };
