'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useSession } from 'next-auth/react';
import { normalizeEmail, SUPER_COMMANDER_EMAIL } from '@/lib/roles';
import { tierFor, type RanksPayload, type Tier } from '@/lib/ranks';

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
  commander: boolean;
  /** Bilinmiyorsa (veri gelmedi) null. */
  hours: number | null;
  tier: Tier;
}

export function rankOf(payload: RanksPayload | null, userId?: string | null, email?: string | null): Rank {
  const mail = normalizeEmail(email);
  const commander =
    mail === SUPER_COMMANDER_EMAIL ||
    (!!payload && [userId, mail].some((id) => !!id && payload.commanders.includes(id)));
  if (!payload) return { commander, hours: null, tier: tierFor(0) };
  const hours = Math.max(
    (userId && payload.hours[userId]) || 0,
    (mail && payload.hours[mail]) || 0,
  );
  return { commander, hours, tier: tierFor(hours) };
}

export function useRank(userId?: string | null, email?: string | null): Rank {
  return rankOf(useRanksData(), userId, email);
}
