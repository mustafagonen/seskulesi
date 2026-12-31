import { adminDb } from './firebase-admin';
import { SUPER_COMMANDER_EMAIL } from './roles';
import type { RanksPayload } from './ranks';
import { accumulate, type StatsDoc } from './voice-time-calc';

// Sesli odada geçirilen toplam süre, `roomVisits` kayıtlarından (10 Kasım 2026'dan
// beri tutuluyor). Her seferinde tüm kayıtları okumamak için toplamlar
// `systemStats/voiceTime` belgesinde birikir:
//
//   settledUntil: bu andan önce başlamış her ziyaret kapanmış ve `totals`a eklenmiştir.
//   pending:      bu andan sonra başlamış ziyaretlerin şu ana kadarki süresi
//                 (henüz kesinleşmedi, bir sonraki tazelemede yeniden hesaplanır).
//
// Tazeleme yalnızca settledUntil'den sonra başlamış ziyaretleri okur ve bir
// işlem (transaction) içinde yazar; iki sunucu aynı anda tazelese bile bir
// ziyaret iki kez sayılmaz.

const STATS_DOC = 'systemStats/voiceTime';
/** Belge bu kadar eskiyse tazelenir. */
const REFRESH_MS = 15 * 60 * 1000;
/** Aynı sunucu örneği içinde bellek önbelleği. */
const MEMORY_MS = 60 * 1000;

async function commanderIds(): Promise<string[]> {
  const ids = new Set<string>([SUPER_COMMANDER_EMAIL]);
  const snap = await adminDb.collection('users').where('email', '==', SUPER_COMMANDER_EMAIL).get();
  snap.forEach((d) => ids.add(d.id));
  return [...ids];
}

async function refresh(known: string[] = []): Promise<StatsDoc> {
  const ref = adminDb.doc(STATS_DOC);
  // Kök hesabın kimliği bir kez bulunduysa özet belgesinden gelir, yeniden aranmaz.
  const commanders = known.length > 1 && known.includes(SUPER_COMMANDER_EMAIL) ? known : await commanderIds();
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const prev = snap.exists ? (snap.data() as Partial<StatsDoc>) : {};
    const settledUntil = prev.settledUntil ?? 0;
    const now = Date.now();

    const visitsSnap = await tx.get(
      adminDb.collection('roomVisits').where('joinedAt', '>=', settledUntil).orderBy('joinedAt'),
    );
    const visits = visitsSnap.docs.map((d) => d.data());
    const next: StatsDoc = { ...accumulate(prev, visits, now), commanders };
    tx.set(ref, next);
    return next;
  });
}

let memory: { at: number; payload: RanksPayload } | null = null;
let inflight: Promise<RanksPayload> | null = null;

function toPayload(doc: StatsDoc): RanksPayload {
  const minutes: Record<string, number> = {};
  const hours: Record<string, number> = {};
  const ids = new Set([...Object.keys(doc.totals), ...Object.keys(doc.pending)]);
  for (const id of ids) {
    const ms = (doc.totals[id] ?? 0) + (doc.pending[id] ?? 0);
    minutes[id] = Math.floor(ms / 60_000);
    hours[id] = Math.round((ms / 3_600_000) * 10) / 10;
  }
  return { minutes, hours, commanders: doc.commanders, updatedAt: doc.updatedAt };
}

async function load(): Promise<RanksPayload> {
  const snap = await adminDb.doc(STATS_DOC).get();
  const data = snap.exists ? (snap.data() as StatsDoc) : null;
  if (data && Date.now() - data.updatedAt < REFRESH_MS) return toPayload(data);
  try {
    return toPayload(await refresh(data?.commanders));
  } catch (err) {
    console.error('[voice-time] tazeleme başarısız:', err);
    if (data) return toPayload(data);
    throw err;
  }
}

/** Herkesin sesli oda süresi ve kök hesabın kimlikleri. */
export async function getRanks(): Promise<RanksPayload> {
  if (!adminDb) throw new Error('Firestore yönetici bağlantısı yok.');
  if (memory && Date.now() - memory.at < MEMORY_MS) return memory.payload;
  if (!inflight) {
    inflight = load()
      .then((payload) => {
        memory = { at: Date.now(), payload };
        return payload;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
