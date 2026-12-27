import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { RoomPlay, RoomVisit } from './types';

const DAY = 24 * 60 * 60 * 1000;
/** Bir seferde okunan geçmiş. Eskisi, istenirse aynı büyüklükte parçalarla gelir. */
export const HISTORY_STEP_MS = 14 * DAY;
/** Oda kayıtları bu tarihte tutulmaya başlandı; öncesini sormak boşuna. */
export const HISTORY_START = Date.UTC(2026, 10, 9);
const CACHE_MS = 2 * 60_000;

export interface HistoryPart {
  visits: RoomVisit[];
  plays: RoomPlay[];
}

const cache = new Map<string, { at: number; part: Promise<HistoryPart> }>();

/**
 * Odanın `from`–`to` arasındaki ziyaretleri ve oyunları. Canlı dinlenmez: odadakilerin
 * nabzı her yazıldığında bütün kayıtlar yeniden sayılıyordu. Sorgu yalnızca tarihe göre
 * süzer (bileşik dizin gerekmez), oda ayıklaması burada yapılır.
 */
export async function loadHistory(roomId: string, from: number, to: number): Promise<HistoryPart> {
  if (!db) return { visits: [], plays: [] };
  const firestore = db;
  const key = `${from}|${to}`;
  let hit = cache.get(key);
  if (!hit || Date.now() - hit.at > CACHE_MS) {
    const range = (name: string, field: string) =>
      getDocs(query(collection(firestore, name), where(field, '>=', from), where(field, '<', to)));
    const part = Promise.all([range('roomVisits', 'joinedAt'), range('roomPlays', 'startedAt')])
      .then(([visits, plays]) => ({
        visits: visits.docs.map((d) => d.data() as RoomVisit),
        plays: plays.docs.map((d) => d.data() as RoomPlay),
      }));
    hit = { at: Date.now(), part };
    cache.set(key, hit);
    part.catch(() => cache.delete(key));
  }
  const all = await hit.part;
  return {
    visits: all.visits.filter((v) => v.roomId === roomId),
    plays: all.plays.filter((p) => p.roomId === roomId),
  };
}

/** Pencere sınırları gün başına yuvarlanır: aynı gün yeniden açılınca önbellek tutar. */
export function historyEdge(stepsBack: number, now = Date.now()): number {
  if (stepsBack === 0) return Math.ceil((now + 1) / DAY) * DAY;
  return historyEdge(0, now) - stepsBack * HISTORY_STEP_MS;
}
