/**
 * Sistem ayarlarının Firestore'dan BAĞIMSIZ ikinci deposu (Netlify Blobs).
 *
 * Firestore'un günlük kotası dolduğunda ayarlar ne okunabiliyor ne de
 * kaydedilebiliyordu; tam da LiveKit hesabını değiştirmek gerektiği anda
 * konsol kilitleniyordu. Ayarlar artık buraya da yazılır.
 *
 *  - Netlify üzerinde kimlik bilgisi otomatik gelir, ek ayar gerekmez.
 *  - Netlify dışında (ör. `npm run dev`) depo yoktur; çağrılar sessizce
 *    "kullanılamıyor" döner ve sistem yalnızca Firestore ile çalışır.
 *  - Yalnızca SUNUCUDA kullanılır: kayıtlar gizli anahtar içerir.
 */
import { getStore } from '@netlify/blobs';

const STORE_NAME = 'system-settings';
const TIMEOUT_MS = 3000;

export interface MirrorAudit {
  id: string;
  section: string;
  actorEmail: string;
  at: string;
  changedFields: string[];
  summary: string;
}

export interface MirrorRecord {
  data: Record<string, unknown>;
  updatedAt: string | null;
  updatedBy: string | null;
  /** Firestore'a henüz işlenememiş denetim kayıtları. */
  pendingAudit?: MirrorAudit[];
}

export type MirrorRead = { ok: true; record: MirrorRecord | null } | { ok: false };

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Yedek depo ${TIMEOUT_MS / 1000} sn içinde yanıt vermedi.`)), TIMEOUT_MS);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** Netlify dışında çalışırken beklenen durum; günlüğü kirletmesin. */
function warnUnlessMissing(action: string, err: unknown) {
  if (err instanceof Error && err.name === 'MissingBlobsEnvironmentError') return;
  console.warn(`[settingsMirror] ${action}:`, err instanceof Error ? err.message : err);
}

async function fetchRecord(key: string): Promise<MirrorRecord | null> {
  try {
    // Güçlü tutarlılık: az önce kaydedilen değer diğer örneklerde hemen görünsün.
    return await getStore({ name: STORE_NAME, consistency: 'strong' }).get(key, { type: 'json' });
  } catch (err) {
    if (err instanceof Error && err.name === 'BlobsConsistencyError') {
      return await getStore(STORE_NAME).get(key, { type: 'json' });
    }
    throw err;
  }
}

export async function readMirror(key: string): Promise<MirrorRead> {
  try {
    const record = await withTimeout(fetchRecord(key));
    if (!record || typeof record.data !== 'object' || record.data === null) return { ok: true, record: null };
    return { ok: true, record };
  } catch (err) {
    warnUnlessMissing(`"${key}" okunamadı`, err);
    return { ok: false };
  }
}

export async function writeMirror(key: string, record: MirrorRecord): Promise<boolean> {
  try {
    await withTimeout(getStore(STORE_NAME).setJSON(key, record));
    return true;
  } catch (err) {
    warnUnlessMissing(`"${key}" yazılamadı`, err);
    return false;
  }
}
