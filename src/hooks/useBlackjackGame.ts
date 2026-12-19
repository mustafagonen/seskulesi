'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { fromDoc } from '@/lib/games/blackjack/doc';
import type { BJAction, BJState } from '@/lib/games/blackjack/types';

interface ApiOut {
  error?: string;
  state?: BJState | null;
  advanced?: boolean;
  serverNow?: number;
}

async function call(roomId: string, action: Record<string, unknown>): Promise<ApiOut> {
  const res = await fetch('/api/games/blackjack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomId, action }),
  });
  const data = (await res.json().catch(() => ({}))) as ApiOut;
  if (!res.ok || data.error) throw new Error(data.error || 'Hamle uygulanamadı.');
  return data;
}

export function useBlackjackGame(roomId: string) {
  const [published, setPublished] = useState<BJState | null>(null);
  const [local, setLocal] = useState<BJState | null>(null);
  const skew = useRef(0);

  useEffect(() => {
    if (!roomId || !db) return;
    return onSnapshot(doc(db, 'rooms', roomId, 'blackjack', 'main'), (snap) => {
      const state = snap.exists() ? fromDoc(snap.data() as Record<string, unknown>) : null;
      setPublished(state);
      if (!state) setLocal(null);
    });
  }, [roomId]);

  const state = useMemo<BJState | null>(() => {
    if (local && (!published || local.version > published.version)) return local;
    return published;
  }, [published, local]);

  const dispatch = useCallback(async (action: BJAction | { type: string; [k: string]: unknown }) => {
    const out = await call(roomId, action as Record<string, unknown>);
    if (out.serverNow) skew.current = out.serverNow - Date.now();
    if (out.state) setLocal(out.state);
    return out;
  }, [roomId]);

  const tick = useCallback(async () => {
    const out = await dispatch({ type: 'hurry' });
    return !!out.advanced;
  }, [dispatch]);

  const now = useCallback(() => Date.now() + skew.current, []);

  return { state, dispatch, tick, now };
}
