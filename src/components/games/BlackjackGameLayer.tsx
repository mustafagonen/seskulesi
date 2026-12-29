'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { useBlackjackGame } from '@/hooks/useBlackjackGame';
import { emptyTable, seatOf } from '@/lib/games/blackjack/engine';
import { BlackjackTable } from './blackjack/BlackjackTable';
import { CasinoLoader } from './cards/Casino';

type Game = ReturnType<typeof useBlackjackGame>;

export function BlackjackGameLayer({ game, open }: { game: Game; open: boolean }) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const { state, dispatch, now, ready } = game;
  const [empty] = useState(() => emptyTable());
  const table = state ?? empty;
  const mySeat = userId ? seatOf(table, userId) : -1;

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

  // Masanın durumu gelene kadar yükleme ekranı; bağlantı gecikirse boş masa yine de açılır.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!open || ready) return;
    const id = window.setTimeout(() => setWaited(true), 3000);
    return () => window.clearTimeout(id);
  }, [open, ready]);

  return (
    <div className={`bj-layer ${open ? '' : 'is-hidden'}`}>
      {open && ready === false && !waited && <CasinoLoader game="blackjack" text="Masa hazırlanıyor…" />}
      {open && (
        <BlackjackTable state={table} userId={userId} now={now} onAction={act} />
      )}
    </div>
  );
}
