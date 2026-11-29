'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { seatOf } from '@/lib/games/kule101/engine';
import { fromGameDoc, type GameKey } from '@/lib/games/kule101/persist';
import type { Kule101Action, Kule101State } from '@/lib/games/kule101/types';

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

  const publicTable = tables.find((t) => t.id === tableId)?.state ?? null;
  const ownView = view && view.tableId === tableId ? view.state : null;

  // Herkese açık belge benden yeniyse, kendi elimi sunucudan tazele.
  useEffect(() => {
    if (!roomId || !tableId || !publicTable || !userId) return;
    if (seatOf(publicTable, userId) < 0) return;
    if (ownView && ownView.version >= publicTable.version) return;
    if (fetching.current) return;
    fetching.current = true;
    call({ game, roomId, tableId, op: 'view' })
      .then((out) => {
        if (out.state && tableIdRef.current === tableId) setView({ tableId, state: out.state });
      })
      .catch(() => {})
      .finally(() => { fetching.current = false; });
  }, [game, roomId, tableId, publicTable, ownView, userId]);

  const table = useMemo<Kule101State | null>(() => {
    if (!publicTable) return null;
    if (!ownView) return publicTable;
    if (ownView.version >= publicTable.version) return ownView;
    const mine = seatOf(publicTable, userId);
    if (mine < 0 || ownView.hands[mine]?.length !== publicTable.hands[mine]?.length) return publicTable;
    return { ...publicTable, hands: publicTable.hands.map((h, i) => (i === mine ? ownView.hands[i] : h)) };
  }, [publicTable, ownView, userId]);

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
    if (!out.tableId) throw new Error('Masa kurulamadı.');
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
