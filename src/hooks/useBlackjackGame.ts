'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { gameCall, serverClock, watchTables, type LiveReply } from '@/lib/games/live-client';
import { fromDoc } from '@/lib/games/blackjack/doc';
import type { BJAction, BJState } from '@/lib/games/blackjack/types';

interface ApiOut extends LiveReply {
  state?: BJState | null;
  advanced?: boolean;
}

export function useBlackjackGame(roomId: string) {
  const [published, setPublished] = useState<BJState | null>(null);
  const [rev, setRev] = useState(0);
  const [local, setLocal] = useState<BJState | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!roomId) return;
    return watchTables(roomId, 'blackjack', (rows) => {
      const state = fromDoc(rows[0]?.doc);
      setPublished(state);
      setReady(true);
      setRev(rows[0]?.rev ?? 0);
      // Masa boşalıp yeniden kurulduysa sürüm baştan başlar: eski yerel kopya takılı kalmasın.
      setLocal((cur) => (!state || (cur && state.version + 20 < cur.version) ? null : cur));
    });
  }, [roomId]);

  const state = useMemo<BJState | null>(() => {
    if (local && (!published || local.version > published.version)) return local;
    return published;
  }, [published, local]);

  const dispatch = useCallback(async (action: BJAction | { type: string; [k: string]: unknown }) => {
    const out = await gameCall<ApiOut>('/api/games/blackjack', { roomId, action });
    if (out.state) setLocal(out.state);
    return out;
  }, [roomId]);

  /** Yalnızca masayı kuran çağırabilir: el biter, herkes fişiyle kalkar. */
  const dissolve = useCallback(async () => { await gameCall<ApiOut>('/api/games/blackjack', { roomId, op: 'dissolve' }); }, [roomId]);

  return { state, rev, ready, dispatch, dissolve, now: serverClock };
}
