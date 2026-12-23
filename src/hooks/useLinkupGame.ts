'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { fromDoc } from '@/lib/games/linkup/doc';
import type { LinkupAction, LinkupState } from '@/lib/games/linkup/types';

export interface LinkupMatch {
  id: string;
  state: LinkupState;
}

interface ApiOut {
  ok?: boolean;
  error?: string;
  matchId?: string;
  state?: LinkupState | null;
  advanced?: boolean;
  removed?: boolean;
  serverNow?: number;
}

async function call(body: Record<string, unknown>): Promise<ApiOut> {
  // Yanıt vermeyen istek sırayı sonsuza dek kilitlemesin.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  let res: Response;
  try {
    res = await fetch('/api/games/linkup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch {
    throw new Error(ctl.signal.aborted ? 'Masa yanıt vermedi, tekrar dene.' : 'Bağlantı hatası, tekrar dene.');
  } finally {
    clearTimeout(timer);
  }
  const data = (await res.json().catch(() => ({}))) as ApiOut;
  if (!res.ok || data.error) throw new Error(data.error || 'Maç güncellenemedi.');
  return data;
}

export function useLinkupGame(roomId: string) {
  const [matches, setMatches] = useState<LinkupMatch[]>([]);
  const [matchId, setMatchId] = useState<string | null>(null);
  const idRef = useRef<string | null>(null);
  const [local, setLocal] = useState<LinkupMatch | null>(null);
  /** Sunucu saati - yerel saat farkı (geri sayım için). */
  const skew = useRef(0);

  useEffect(() => {
    if (!roomId || !db) return;
    return onSnapshot(collection(db, 'rooms', roomId, 'linkup'), (snap) => {
      const next = snap.docs.flatMap((d) => {
        const state = fromDoc(d.data() as Record<string, unknown>);
        return state ? [{ id: d.id, state }] : [];
      });
      next.sort((a, b) => (a.state.phase === 'lobby' ? 0 : 1) - (b.state.phase === 'lobby' ? 0 : 1));
      setMatches(next);
    });
  }, [roomId]);

  const selectMatch = useCallback((id: string | null) => {
    idRef.current = id;
    setMatchId(id);
    setLocal(null);
  }, []);

  const published = matches.find((m) => m.id === matchId)?.state ?? null;
  const match = useMemo<LinkupState | null>(() => {
    if (!published) return null;
    if (local && local.id === matchId && local.state.version > published.version) return local.state;
    return published;
  }, [published, local, matchId]);

  const dispatch = useCallback(async (action: LinkupAction) => {
    const id = idRef.current;
    if (!id) throw new Error('Maç seçili değil.');
    const out = await call({ roomId, matchId: id, op: 'act', action });
    if (out.serverNow) skew.current = out.serverNow - Date.now();
    if (out.removed) {
      selectMatch(null);
      return out;
    }
    if (out.state && idRef.current === id) setLocal({ id, state: out.state });
    return out;
  }, [roomId, selectMatch]);

  const createMatch = useCallback(async () => {
    const out = await call({ roomId, op: 'create' });
    if (!out.matchId) throw new Error('Maç kurulamadı.');
    selectMatch(out.matchId);
    return out.matchId;
  }, [roomId, selectMatch]);

  const dissolve = useCallback(async () => {
    const id = idRef.current;
    if (id) await call({ roomId, matchId: id, op: 'dissolve' });
    selectMatch(null);
  }, [roomId, selectMatch]);

  const tick = useCallback(async () => {
    const out = await dispatch({ type: 'hurry' });
    return !!out.advanced;
  }, [dispatch]);

  const now = useCallback(() => Date.now() + skew.current, []);

  return { matches, match, matchId, selectMatch, dispatch, createMatch, dissolve, tick, now };
}
