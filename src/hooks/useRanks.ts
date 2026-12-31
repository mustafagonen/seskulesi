'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useSession } from 'next-auth/react';
import { normalizeEmail, SUPER_COMMANDER_EMAIL } from '@/lib/roles';
import { levelFor, tierFor, type RanksPayload, type Tier } from '@/lib/ranks';

// Tüm rozetler tek bir paylaşılan veri kaynağından beslenir: sayfada kaç rozet
// olursa olsun sunucuya 5 dakikada en fazla bir istek gider.

const REFRESH_MS = 5 * 60 * 1000;

let data: RanksPayload | null = null;
let fetchedAt = 0;
let loading = false;
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

async function fetchRanks() {
  if (loading || Date.now() - fetchedAt < REFRESH_MS) return;
  loading = true;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch('/api/stats/ranks', { signal: ctrl.signal });
    if (res.ok) {
      data = (await res.json()) as RanksPayload;
      fetchedAt = Date.now();
      emit();
    } else if (res.status === 401) {
      fetchedAt = Date.now() - REFRESH_MS + 30_000;
    }
  } catch {
    // ağ hatası: bir sonraki kullanımda yeniden denenir
  } finally {
    clearTimeout(timer);
    loading = false;
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useRanksData(): RanksPayload | null {
  const { status } = useSession();
  const snapshot = useSyncExternalStore(subscribe, () => data, () => null);
  useEffect(() => {
    if (status !== 'authenticated') return;
    fetchRanks();
    const id = window.setInterval(fetchRanks, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [status]);
  return snapshot;
}

export interface Rank {
  /** Sitenin sahibi: çerçevesinde taç vardır, rütbe adı yazılmaz. */
  owner: boolean;
  /** Bilinmiyorsa (veri gelmedi) null. */
  minutes: number | null;
  level: number;
  tier: Tier;
}

export function rankOf(payload: RanksPayload | null, userId?: string | null, email?: string | null): Rank {
  const mail = normalizeEmail(email);
  const owner =
    mail === SUPER_COMMANDER_EMAIL ||
    (!!payload && [userId, mail].some((id) => !!id && payload.commanders.includes(id)));
  if (!payload) return { owner, minutes: null, level: 1, tier: tierFor(0) };
  // Tarayıcı önbelleğindeki eski yanıtta yalnızca saat bulunabilir.
  const read = (id?: string | null) => (id ? payload.minutes?.[id] ?? (payload.hours?.[id] ?? 0) * 60 : 0);
  const minutes = Math.max(read(userId), read(mail));
  return { owner, minutes, level: levelFor(minutes), tier: tierFor(minutes) };
}

export function useRank(userId?: string | null, email?: string | null): Rank {
  return rankOf(useRanksData(), userId, email);
}
