'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, runTransaction, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { applyAction, waitingTable } from '@/lib/games/kule101/engine';
import { playBotTurn } from '@/lib/games/kule101/bot';
import { fromGameDoc, toGameDoc } from '@/lib/games/kule101/persist';
import type { Kule101Action, Kule101State } from '@/lib/games/kule101/types';

export interface RoomTable {
  id: string;
  state: Kule101State;
}

function mineTable(tables: RoomTable[], userId: string) {
  if (!userId) return null;
  const mine = tables.filter((t) => t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
  return mine.find((t) => t.state.phase === 'playing')
    || mine.find((t) => t.state.phase === 'finished')
    || mine[0]
    || null;
}

const col = (roomId: string) => collection(db, 'rooms', roomId, 'minigames');
const refOf = (roomId: string, tableId: string) => doc(db, 'rooms', roomId, 'minigames', tableId);

export function useRoomGame(roomId: string, userId: string) {
  const [tables, setTables] = useState<RoomTable[]>([]);
  const [tableId, setTableId] = useState<string | null>(null);
  const tableIdRef = useRef<string | null>(null);
  tableIdRef.current = tableId;
  const tablesRef = useRef(tables);
  tablesRef.current = tables;
  const table = tables.find((t) => t.id === tableId)?.state ?? null;

  useEffect(() => {
    if (!roomId || !db) return;
    return onSnapshot(col(roomId), (snap) => {
      const next = snap.docs.flatMap((d) => {
        const state = fromGameDoc(d.data() as Record<string, unknown>);
        return state ? [{ id: d.id, state }] : [];
      });
      next.sort((a, b) => (a.state.phase === 'lobby' ? 0 : 1) - (b.state.phase === 'lobby' ? 0 : 1));
      setTables(next);
    });
  }, [roomId]);

  const write = useCallback(async (id: string, next: Kule101State) => {
    await setDoc(refOf(roomId, id), toGameDoc(next));
  }, [roomId]);

  const selectTable = useCallback((id: string | null) => {
    tableIdRef.current = id;
    setTableId(id);
  }, []);

  const dispatch = useCallback(async (action: Kule101Action) => {
    const id = tableIdRef.current;
    const current = tablesRef.current.find((t) => t.id === id)?.state ?? null;
    if (!id || !current) throw new Error('Masa seçili değil.');
    const next = applyAction(current, action, userId);
    const humans = next.seats.filter((s) => s.type === 'human').length;
    if (next.phase === 'lobby' && humans === 0) {
      await deleteDoc(refOf(roomId, id));
      selectTable(null);
      return next;
    }
    await write(id, next);
    return next;
  }, [roomId, selectTable, userId, write]);

  const createTable = useCallback(async (name: string) => {
    const existing = mineTable(tablesRef.current, userId);
    if (existing) {
      selectTable(existing.id);
      return existing.id;
    }
    const ref = doc(col(roomId));
    await setDoc(ref, toGameDoc(waitingTable(userId, name)));
    selectTable(ref.id);
    return ref.id;
  }, [roomId, selectTable, userId]);

  const closeTable = useCallback(async () => {
    const id = tableIdRef.current;
    const current = tablesRef.current.find((t) => t.id === id)?.state ?? null;
    if (!id || !current) {
      selectTable(null);
      return;
    }
    if (current.phase === 'lobby' && current.hostId === userId) {
      await deleteDoc(refOf(roomId, id));
    }
    selectTable(null);
  }, [roomId, selectTable, userId]);

  const dissolve = useCallback(async () => {
    const id = tableIdRef.current;
    if (!id) {
      selectTable(null);
      return;
    }
    await deleteDoc(refOf(roomId, id));
    selectTable(null);
  }, [roomId, selectTable]);

  const runBot = useCallback(async (version: number, turn: number) => {
    const id = tableIdRef.current;
    if (!db || !id) return;
    const ref = refOf(roomId, id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists() ? fromGameDoc(snap.data() as Record<string, unknown>) : null;
      if (!current || current.phase !== 'playing') return;
      if (current.version !== version || current.turn !== turn) return;
      if (current.seats[turn]?.type !== 'bot') return;
      const next = playBotTurn(current);
      if (next.version === current.version) return;
      tx.set(ref, toGameDoc(next));
    });
  }, [roomId]);

  return { tables, table, tableId, selectTable, dispatch, createTable, closeTable, dissolve, runBot };
}
