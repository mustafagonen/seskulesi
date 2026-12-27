'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameCall, serverClock, watchTables, type LiveReply } from '@/lib/games/live-client';
import { fromDoc } from '@/lib/games/poker/doc';
import { holeOpen, seatOf } from '@/lib/games/poker/engine';
import type { PokerAction, PokerState } from '@/lib/games/poker/types';

export interface PokerTableRef {
  id: string; rev: number;
  state: PokerState;
}

interface ApiOut extends LiveReply {
  tableId?: string;
  state?: PokerState | null;
  advanced?: boolean;
  removed?: boolean;
}

const call = (body: Record<string, unknown>) => gameCall<ApiOut>('/api/games/poker', body);

export function usePokerGame(roomId: string, userId: string) {
  const [tables, setTables] = useState<PokerTableRef[]>([]);
  const [tableId, setTableId] = useState<string | null>(null);
  const idRef = useRef<string | null>(null);
  /** Sunucudan gelen, kendi kartlarımın açık olduğu görünüm. */
  const [view, setView] = useState<{ tableId: string; state: PokerState } | null>(null);
  const [held, setHeld] = useState<PokerTableRef | null>(null);
  const fetching = useRef(false);
  /** Süren hamle sayısı: yanıtı elimi zaten getirecek, ayrıca istemek boşuna okuma olur. */
  const acting = useRef(0);

  useEffect(() => {
    if (!roomId) return;
    return watchTables(roomId, 'poker', (rows) => {
      const next = rows.flatMap((d) => {
        const state = fromDoc(d.doc);
        return state ? [{ id: d.id, rev: d.rev, state }] : [];
      });
      next.sort((a, b) => (a.state.phase === 'lobby' ? 0 : 1) - (b.state.phase === 'lobby' ? 0 : 1));
      setTables(next);
    });
  }, [roomId]);

  const selectTable = useCallback((id: string | null) => {
    idRef.current = id;
    setTableId(id);
    setView(null);
  }, []);

  const pub = tables.find((t) => t.id === tableId)?.state ?? (held?.id === tableId ? held.state : null);
  const own = view && view.tableId === tableId ? view.state : null;
  const mine = pub && userId ? seatOf(pub, userId) : -1;
  // Elim, açık belgedeki kart sayısıyla tutmalı: süre dolunca yerime oynanan kart elde kalmasın.
  const ownReady = mine >= 0 && !!own && own.dealId === pub?.dealId && seatOf(own, userId) === mine
    && (own.holes[mine]?.length ?? -1) === (pub?.holes[mine]?.length ?? -2)
    && (holeOpen(own.holes[mine]) || (pub?.holes[mine]?.length ?? 0) === 0);

  const pubVersion = pub?.version ?? 0;
  // Kartlarım yeni dağıtıldığında ya da bir botun yerine geçtiğimde sunucudan alınır.
  useEffect(() => {
    if (!roomId || !tableId || !userId || mine < 0) return;
    if (ownReady) return;
    let stop = false;
    let wait = 0;
    const run = () => {
      if (stop || fetching.current) return;
      if (acting.current) { wait = window.setTimeout(run, 250); return; }
      fetching.current = true;
      call({ roomId, tableId, op: 'view' })
        // Etki yeniden çalışmış olsa da (hızlı bot hamleleri) gelen eli at: yalnızca daha eskiyse yoksay.
        .then((out) => {
          const got = out.state;
          if (!got || idRef.current !== tableId) return;
          setView((prev) => (prev && prev.tableId === tableId && prev.state.version > got.version ? prev : { tableId, state: got }));
        })
        .catch(() => {})
        .finally(() => { fetching.current = false; });
    };
    run();
    const id = window.setInterval(run, 1500);
    return () => { stop = true; window.clearInterval(id); window.clearTimeout(wait); };
  }, [roomId, tableId, userId, mine, ownReady, pubVersion]);

  const table = useMemo<PokerState | null>(() => {
    if (!pub) return null;
    if (mine < 0 || !own || own.dealId !== pub.dealId) return pub;
    if (own.version >= pub.version) return own;
    // Elim eskiyse (kart sayısı tutmuyor) eski kartları gösterme; yenisi birazdan gelir.
    if ((own.holes[mine]?.length ?? 0) !== (pub.holes[mine]?.length ?? 0)) return pub;
    // Kendi elim sunucudan gelen görünümden; geri kalan her şey en güncel herkese açık durumdan.
    return { ...pub, holes: pub.holes.map((h, i) => (i === mine ? own.holes[mine] : h)) };
  }, [pub, own, mine]);

  const dispatch = useCallback(async (action: PokerAction | { type: string; [k: string]: unknown }) => {
    const id = idRef.current;
    if (!id) throw new Error('Masa seçili değil.');
    acting.current += 1;
    const out = await call({ roomId, tableId: id, op: 'act', action }).finally(() => { acting.current -= 1; });
    if (out.removed) { selectTable(null); return out; }
    const got = out.state;
    if (got && idRef.current === id) setView((prev) => (prev && prev.tableId === id && prev.state.version > got.version ? prev : { tableId: id, state: got }));
    return out;
  }, [roomId, selectTable]);

  const createTable = useCallback(async () => {
    const out = await call({ roomId, op: 'create' });
    if (!out.tableId || !out.state) throw new Error('Masa kurulamadı.');
    setHeld({ id: out.tableId, rev: 0, state: out.state });
    selectTable(out.tableId);
    return out.tableId;
  }, [roomId, selectTable]);

  const dissolve = useCallback(async () => {
    const id = idRef.current;
    if (id) await call({ roomId, tableId: id, op: 'dissolve' });
    selectTable(null);
  }, [roomId, selectTable]);

  return { tables, table, tableId, selectTable, dispatch, createTable, dissolve, now: serverClock };
}
