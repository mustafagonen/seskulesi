'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameCall, serverClock, watchTables, type LiveReply } from '@/lib/games/live-client';
import { fromDoc } from '@/lib/games/linkup/doc';
import type { LinkupAction, LinkupState } from '@/lib/games/linkup/types';

export interface LinkupMatch {
  id: string;
  rev: number;
  state: LinkupState;
}

interface ApiOut extends LiveReply {
  matchId?: string;
  state?: LinkupState | null;
  advanced?: boolean;
  removed?: boolean;
}

const call = (body: Record<string, unknown>) => gameCall<ApiOut>('/api/games/linkup', body);

export function useLinkupGame(roomId: string) {
  const [matches, setMatches] = useState<LinkupMatch[]>([]);
  const [matchId, setMatchId] = useState<string | null>(null);
  const idRef = useRef<string | null>(null);
  const [local, setLocal] = useState<Pick<LinkupMatch, 'id' | 'state'> | null>(null);

  useEffect(() => {
    if (!roomId) return;
    return watchTables(roomId, 'linkup', (rows) => {
      const next = rows.flatMap((d) => {
        const state = fromDoc(d.doc);
        return state ? [{ id: d.id, rev: d.rev, state }] : [];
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

  return { matches, match, matchId, selectMatch, dispatch, createMatch, dissolve, now: serverClock };
}
