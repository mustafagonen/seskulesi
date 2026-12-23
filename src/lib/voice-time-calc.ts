// Sesli oda süresi toplamının saf hesap kısmı (veritabanına dokunmaz; test edilebilir).
// Açıklama için voice-time.ts'e bakın.

/** Bu kadar süredir nabız atmayan ve kapanmamış ziyaret, son nabızda bitmiş sayılır. */
export const STALE_MS = 10 * 60 * 1000;
/** Tek bir ziyaretin sayılabilecek en uzun süresi (unutulmuş sekme vb.). */
export const MAX_VISIT_MS = 16 * 60 * 60 * 1000;

export interface StatsDoc {
  totals: Record<string, number>;
  pending: Record<string, number>;
  settledUntil: number;
  commanders: string[];
  updatedAt: number;
}

interface Visit {
  userId: string;
  joinedAt: number;
  lastSeenAt: number;
  leftAt: number | null;
}

function visitEnd(v: Visit, now: number): { end: number; settled: boolean } {
  const settled = v.leftAt != null || now - v.lastSeenAt > STALE_MS;
  const raw = v.leftAt ?? (settled ? v.lastSeenAt : now);
  const end = Math.min(Math.max(raw, v.joinedAt), v.joinedAt + MAX_VISIT_MS);
  return { end, settled };
}

/** Aynı kişinin çakışan ziyaretlerini (iki sekme vb.) birleştirerek süreyi toplar. */
function sumByUser(spans: { userId: string; start: number; end: number }[]): Record<string, number> {
  const byUser = new Map<string, [number, number][]>();
  for (const s of spans) {
    if (s.end <= s.start) continue;
    const list = byUser.get(s.userId) ?? [];
    list.push([s.start, s.end]);
    byUser.set(s.userId, list);
  }
  const out: Record<string, number> = {};
  for (const [userId, list] of byUser) {
    list.sort((a, b) => a[0] - b[0]);
    let total = 0;
    let [cs, ce] = list[0];
    for (const [s, e] of list.slice(1)) {
      if (s > ce) {
        total += ce - cs;
        cs = s;
        ce = e;
      } else ce = Math.max(ce, e);
    }
    total += ce - cs;
    out[userId] = total;
  }
  return out;
}


function toVisit(raw: Record<string, unknown>): Visit | null {
  const userId = raw.userId;
  if (typeof userId !== 'string' || !userId || userId.startsWith('guest_')) return null;
  if (typeof raw.joinedAt !== 'number') return null;
  return {
    userId,
    joinedAt: raw.joinedAt,
    lastSeenAt: typeof raw.lastSeenAt === 'number' ? raw.lastSeenAt : raw.joinedAt,
    leftAt: typeof raw.leftAt === 'number' ? raw.leftAt : null,
  };
}

/**
 * Önceki özete, `settledUntil`den sonra başlamış ziyaretleri işler.
 * Kesinleşen (sınırdan önce başlayan) ziyaretler `totals`a bir kez eklenir;
 * sınırdan sonrakiler `pending`de durur ve her seferinde baştan hesaplanır.
 */
export function accumulate(
  prev: Partial<StatsDoc>,
  rawVisits: Record<string, unknown>[],
  now: number,
): Omit<StatsDoc, 'commanders'> {
  const totals = { ...(prev.totals ?? {}) };
  const from = prev.settledUntil ?? 0;
  const visits = rawVisits
    .map(toVisit)
    .filter((v): v is Visit => !!v && v.joinedAt >= from)
    .sort((a, b) => a.joinedAt - b.joinedAt);

  // Yeni sınır: kapanmamış ilk ziyaretin başlangıcı (yoksa şu an).
  const firstOpen = visits.find((v) => !visitEnd(v, now).settled);
  const settledUntil = firstOpen ? firstOpen.joinedAt : now;

  const settledSpans: { userId: string; start: number; end: number }[] = [];
  const pendingSpans: { userId: string; start: number; end: number }[] = [];
  for (const v of visits) {
    const span = { userId: v.userId, start: v.joinedAt, end: visitEnd(v, now).end };
    if (v.joinedAt < settledUntil) settledSpans.push(span);
    else pendingSpans.push(span);
  }
  for (const [userId, ms] of Object.entries(sumByUser(settledSpans))) {
    totals[userId] = (totals[userId] ?? 0) + ms;
  }
  return { totals, pending: sumByUser(pendingSpans), settledUntil, updatedAt: now };
}
