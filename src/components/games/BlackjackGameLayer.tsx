'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { useBlackjackGame } from '@/hooks/useBlackjackGame';
import { emptyTable, seatOf } from '@/lib/games/blackjack/engine';
import { BlackjackTable } from './blackjack/BlackjackTable';

type Game = ReturnType<typeof useBlackjackGame>;

export function BlackjackGameLayer({ game, open }: { game: Game; open: boolean }) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const { state, dispatch, tick, now } = game;
  const [empty] = useState(() => emptyTable());
  const table = state ?? empty;
  const mySeat = userId ? seatOf(table, userId) : -1;

  // Masadaki oyunculardan biri zamanı gelen adımı (krupiye hamlesi, süre dolumu) sunucuya iletir.
  const version = table.version;
  useEffect(() => {
    if (!state || mySeat < 0) return;
    const at = (() => {
      switch (state.phase) {
        case 'betting': return state.deadline || Infinity;
        case 'insurance': case 'playing': return state.deadline;
        case 'dealer': return state.settleAt;
        default: return state.nextAt;
      }
    })();
    if (!Number.isFinite(at)) return;
    let stopped = false;
    let timer = 0;
    const schedule = (delay: number) => {
      timer = window.setTimeout(async () => {
        if (stopped) return;
        try {
          const moved = await tick();
          if (!moved && !stopped) schedule(800);
        } catch {
          if (!stopped) schedule(3000);
        }
      }, delay);
    };
    schedule(Math.max(0, at - now()) + 150 + mySeat * 260);
    // Sekmeye geri dönünce (arka planda zamanlayıcı yavaşlar) hemen yetiş.
    const onVis = () => {
      if (document.visibilityState !== 'visible' || stopped || at > now()) return;
      window.clearTimeout(timer);
      schedule(100 + mySeat * 150);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { stopped = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mySeat, version, tick, now]);

  // Hamleler sırayla gider (art arda fiş tıklamaları kaybolmaz); oyun hamlesi
  // (kart, yeter, katla, böl, sigorta) yanıt gelmeden ikinci kez gönderilmez.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const playing = useRef(false);
  const act = useCallback((action: { type: string; [k: string]: unknown }) => {
    const play = ['hit', 'stand', 'double', 'split', 'insurance', 'ready'].includes(action.type);
    if (play && playing.current) return Promise.resolve();
    if (play) playing.current = true;
    const run = chain.current.then(async () => {
      try { await dispatch(action); }
      catch (e) { toast.error(e instanceof Error ? e.message : 'Hamle uygulanamadı.'); }
      finally { if (play) playing.current = false; }
    });
    chain.current = run;
    return run;
  }, [dispatch]);

  const leave = useCallback(async () => {
    await act({ type: 'leave' });
  }, [act]);

  return (
    <div className={`bj-layer ${open ? '' : 'is-hidden'}`}>
      {open && (
        <BlackjackTable state={table} userId={userId} now={now} onAction={act} onLeaveTable={leave} />
      )}
    </div>
  );
}
