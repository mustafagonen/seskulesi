'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { seatOf } from '@/lib/games/kule101/engine';
import { fromGameDoc, type GameKey } from '@/lib/games/kule101/persist';
import type { Tile } from '@/lib/games/kule101/tiles';
import type { Kule101Action, Kule101State } from '@/lib/games/kule101/types';

/** Herkese açık belgede eller kapalıdır (n: 0). Gerçek yüzde sayı ya da sahte okey vardır. */
function handIsOpen(hand?: Tile[]) {
  return !!hand?.some((t) => t.fake || t.n > 0);
}

export interface RoomTable {
  id: string;
  state: Kule101State;
}

interface ApiOut {
  ok?: boolean;
  error?: string;
  tableId?: string;
  state?: Kule101State | null;
  advanced?: boolean;
  removed?: boolean;
}

async function call(body: Record<string, unknown>): Promise<ApiOut> {
  const res = await fetch('/api/games/kule101', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as ApiOut;
  if (!res.ok || data.error) throw new Error(data.error || 'Masa güncellenemedi.');
  return data;
}

export function useServerGame(game: GameKey, collectionName: string, roomId: string, userId: string) {
  const [tables, setTables] = useState<RoomTable[]>([]);
  const [tableId, setTableId] = useState<string | null>(null);
  const tableIdRef = useRef<string | null>(null);
  tableIdRef.current = tableId;
  /** Sunucudan gelen, kendi elimin açık olduğu görünüm. */
  const [view, setView] = useState<{ tableId: string; state: Kule101State } | null>(null);
  const [held, setHeld] = useState<RoomTable | null>(null);
  const fetching = useRef(false);

  useEffect(() => {
    if (!roomId || !db) return;
    return onSnapshot(collection(db, 'rooms', roomId, collectionName), (snap) => {
      const next = snap.docs.flatMap((d) => {
        const state = fromGameDoc(d.data() as Record<string, unknown>, game);
        return state ? [{ id: d.id, state }] : [];
      });
      next.sort((a, b) => (a.state.phase === 'lobby' ? 0 : 1) - (b.state.phase === 'lobby' ? 0 : 1));
      setTables(next);
    });
  }, [roomId, collectionName, game]);

  const selectTable = useCallback((id: string | null) => {
    tableIdRef.current = id;
    setTableId(id);
    setView(null);
  }, []);

  const publicTable = tables.find((t) => t.id === tableId)?.state
    ?? (held?.id === tableId ? held.state : null);
  const ownView = view && view.tableId === tableId ? view.state : null;

  const mine = publicTable && userId ? seatOf(publicTable, userId) : -1;
  const ownHand = mine >= 0 ? ownView?.hands[mine] : undefined;
  const handReady = handIsOpen(ownHand) && (ownView?.dealId ?? 0) === (publicTable?.dealId ?? 0);

  const pubVersion = publicTable?.version ?? 0;
  // Kapalı genel bakış yetmez; kendi elin açık hali gelene kadar sunucudan iste.
  useEffect(() => {
    if (!roomId || !tableId || !userId || mine < 0) return;
    if (handReady && ownView && ownView.version >= pubVersion) return;
    let stop = false;
    const run = () => {
      if (stop || fetching.current) return;
      fetching.current = true;
      call({ game, roomId, tableId, op: 'view' })
        .then((out) => {
          if (stop || !out.state || tableIdRef.current !== tableId) return;
          setView((prev) => {
            const nextSeat = seatOf(out.state!, userId);
            const prevSeat = prev && prev.tableId === tableId ? seatOf(prev.state, userId) : -1;
            const nextOpen = nextSeat >= 0 && handIsOpen(out.state!.hands[nextSeat]);
            const prevOpen = prevSeat >= 0 && prev ? handIsOpen(prev.state.hands[prevSeat]) : false;
            const sameDeal = !!prev && (prev.state.dealId ?? 0) === (out.state!.dealId ?? 0);
            if (prevOpen && !nextOpen && sameDeal) return prev;
            return { tableId, state: out.state! };
          });
        })
        .catch(() => {})
        .finally(() => { fetching.current = false; });
    };
    run();
    if (handReady) return () => { stop = true; };
    const id = window.setInterval(run, 4000);
    return () => { stop = true; window.clearInterval(id); };
  }, [game, roomId, tableId, userId, mine, handReady, ownView, pubVersion]);

  const table = useMemo<Kule101State | null>(() => {
    if (!publicTable) return null;
    if (mine < 0) return publicTable;
    const open = ownView?.hands[mine];
    const sameDeal = !!ownView && (ownView.dealId ?? 0) === (publicTable.dealId ?? 0);
    if (!ownView || !handIsOpen(open) || !sameDeal) return publicTable;
    if (ownView.version >= publicTable.version) return ownView;
    return { ...publicTable, hands: publicTable.hands.map((h, i) => (i === mine ? (open ?? []) : h)) };
  }, [publicTable, ownView, mine]);

  const dispatch = useCallback(async (action: Kule101Action) => {
    const id = tableIdRef.current;
    if (!id) throw new Error('Masa seçili değil.');
    const out = await call({ game, roomId, tableId: id, op: 'act', action });
    if (out.removed) {
      selectTable(null);
      return out;
    }
    if (out.state && tableIdRef.current === id) setView({ tableId: id, state: out.state });
    return out;
  }, [game, roomId, selectTable]);

  const createTable = useCallback(async () => {
    const out = await call({ game, roomId, op: 'create' });
    if (!out.tableId || !out.state) throw new Error('Masa kurulamadı.');
    setHeld({ id: out.tableId, state: out.state });
    selectTable(out.tableId);
    return out.tableId;
  }, [game, roomId, selectTable]);

  const closeTable = useCallback(async () => {
    const id = tableIdRef.current;
    const current = tables.find((t) => t.id === id)?.state ?? null;
    if (id && current && current.phase === 'lobby' && current.hostId === userId) {
      await call({ game, roomId, tableId: id, op: 'dissolve' });
    }
    selectTable(null);
  }, [game, roomId, selectTable, tables, userId]);

  const dissolve = useCallback(async () => {
    const id = tableIdRef.current;
    if (id) await call({ game, roomId, tableId: id, op: 'dissolve' });
    selectTable(null);
  }, [game, roomId, selectTable]);

  /** Süre kontrolü sunucuda yapılır; sıradaki bot ya da süresi dolan oyuncu için hamle yapar. */
  const tick = useCallback(async () => {
    const id = tableIdRef.current;
    if (!id) return false;
    const out = await dispatch({ type: 'hurry' });
    return !!out.advanced;
  }, [dispatch]);

  return { tables, table, tableId, selectTable, dispatch, createTable, closeTable, dissolve, tick };
}
