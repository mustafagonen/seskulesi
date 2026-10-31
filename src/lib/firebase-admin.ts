import admin from 'firebase-admin';

/** Son başlatma hatası (varsa) — tanı ekranlarında gösterilir. */
export let adminInitError: string | null = null;

/**
 * FIREBASE_PRIVATE_KEY değerini, barındırma panellerine yapıştırılırken
 * sık bozulan biçimlerden temizleyerek geçerli PEM'e çevirir:
 *  - çevreleyen tek/çift tırnaklar  ("-----BEGIN ...")
 *  - kaçışlı satır sonları           (\n veya \\n)
 *  - Windows satır sonları           (\r\n)
 *  - base64 kodlu tüm PEM            (FIREBASE_PRIVATE_KEY_BASE64)
 */
function normalizePrivateKey(): string | null {
  const b64 = process.env.FIREBASE_PRIVATE_KEY_BASE64?.trim();
  let raw = b64
    ? Buffer.from(b64, 'base64').toString('utf8')
    : (process.env.FIREBASE_PRIVATE_KEY ?? '');

  raw = raw.trim();
  if (!raw) return null;

  // Çevreleyen tırnakları at
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1);
  }

  // Kaçışlı satır sonlarını gerçek satır sonuna çevir (\\n → \n → newline), CRLF'yi düzelt
  raw = raw.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim();

  // PEM değilse (ör. tek satır base64 gövde) başlık/altlık ekle
  if (!raw.includes('-----BEGIN')) {
    const body = raw.replace(/\s+/g, '');
    const lines = body.match(/.{1,64}/g) ?? [];
    raw = `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----`;
  }

  return raw.endsWith('\n') ? raw : `${raw}\n`;
}

// Helper to get or initialize admin app
function getAdminApp() {
  if (admin.apps.length > 0) return admin.apps[0];

  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = normalizePrivateKey();

  if (!projectId || !clientEmail || !privateKey) {
    adminInitError = 'FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY tanımlı değil.';
    return null;
  }

  try {
    const app = admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });
    adminInitError = null;
    return app;
  } catch (error) {
    adminInitError = error instanceof Error ? error.message : String(error);
    console.error('Firebase Admin initialization error:', error);
    return null;
  }
}

// Export instances with guarded initialization
const app = getAdminApp();
export const adminDb = (app ? app.firestore() : null) as admin.firestore.Firestore;
export const adminAuth = (app ? app.auth() : null) as admin.auth.Auth;

/** Firebase JS config uses *.firebasestorage.app; GCS bucket is still *.appspot.com. */
export function resolveGcsBucketName(): string | null {
  const raw = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (raw?.endsWith('.firebasestorage.app')) {
    return raw.replace(/\.firebasestorage\.app$/, '.appspot.com');
  }
  if (raw) return raw;
  if (projectId) return `${projectId}.appspot.com`;
  return null;
}

export function getAdminBucket() {
  const name = resolveGcsBucketName();
  if (!app || !name) return null;
  return admin.storage().bucket(name);
}

let existingBucket: Promise<ReturnType<ReturnType<typeof admin.storage>['bucket']> | null> | null = null;

export function getExistingAdminBucket() {
  if (!existingBucket) {
    existingBucket = (async () => {
      if (!app) return null;
      const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
      const names = Array.from(new Set([
        resolveGcsBucketName(),
        process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim(),
        projectId ? `${projectId}.appspot.com` : undefined,
        projectId ? `${projectId}.firebasestorage.app` : undefined,
      ].filter((name): name is string => Boolean(name))));

      for (const name of names) {
        try {
          const bucket = admin.storage().bucket(name);
          const [exists] = await bucket.exists();
          if (exists) return bucket;
        } catch {
          // sonraki adayı dene
        }
      }
      return null;
    })();
  }
  return existingBucket;
}
