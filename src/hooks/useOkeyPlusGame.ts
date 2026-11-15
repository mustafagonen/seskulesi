'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, runTransaction, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { applyAction, waitingTable } from '@/lib/games/okeyplus/engine';
import { playBotTurn } from '@/lib/games/okeyplus/bot';
import { fromDoc, toDoc } from '@/lib/games/okeyplus/persist';
import type { OkeyPlusAction, OkeyPlusState } from '@/lib/games/okeyplus/types';
import { notePlay } from '@/lib/history/record';

export interface OkeyTable {
  id: string;
  state: OkeyPlusState;
}

function mineTable(tables: OkeyTable[], userId: string): OkeyTable | null {
  if (!userId) return null;
  const mine = tables.filter((t) => t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
  return mine.find((t) => t.state.phase === 'playing')
    || mine.find((t) => t.state.phase === 'finished')
    || mine[0]
    || null;
}

const col = (roomId: string) => collection(db, 'rooms', roomId, 'okeytables');
const refOf = (roomId: string, tableId: string) => doc(db, 'rooms', roomId, 'okeytables', tableId);

export function useOkeyPlusGame(roomId: string, userId: string) {
  const [tables, setTables] = useState<OkeyTable[]>([]);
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
        const state = fromDoc(d.data() as Record<string, unknown>);
        return state ? [{ id: d.id, state }] : [];
      });
      next.sort((a, b) => (a.state.phase === 'lobby' ? 0 : 1) - (b.state.phase === 'lobby' ? 0 : 1));
      setTables(next);
      for (const row of next) {
        if (row.state.phase === 'lobby') continue;
        const humans = row.state.seats.filter((s) => s.type === 'human');
        const host = row.state.seats.find((s) => s.userId === row.state.hostId);
        notePlay({
          roomId,
          tableId: row.id,
          phase: row.state.phase,
          hostName: host?.name || humans[0]?.name || 'Masa',
          players: humans.map((s) => ({ userId: s.userId, name: s.name })),
        }).catch(() => {});
      }
    });
  }, [roomId]);

  const selectTable = useCallback((id: string | null) => {
    tableIdRef.current = id;
    setTableId(id);
  }, []);

  const dispatch = useCallback(async (action: OkeyPlusAction) => {
    const id = tableIdRef.current;
    if (!db || !id) throw new Error('Masa seçili değil.');
    const ref = refOf(roomId, id);
    let emptied = false;
    let result: OkeyPlusState | null = null;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists() ? fromDoc(snap.data() as Record<string, unknown>) : null;
      if (!current) throw new Error('Masa yok.');
      const next = applyAction(current, action, userId);
      const humans = next.seats.filter((s) => s.type === 'human').length;
      if (next.phase === 'lobby' && humans === 0) {
        tx.delete(ref);
        emptied = true;
      } else {
        tx.set(ref, toDoc(next));
      }
      result = next;
    });
    if (emptied) selectTable(null);
    return result;
  }, [roomId, selectTable, userId]);

  const createTable = useCallback(async (name: string) => {
    const existing = mineTable(tablesRef.current, userId);
    if (existing) { selectTable(existing.id); return existing.id; }
    const ref = doc(col(roomId));
    await setDoc(ref, toDoc(waitingTable(userId, name)));
    selectTable(ref.id);
    return ref.id;
  }, [roomId, selectTable, userId]);

  const closeTable = useCallback(async () => {
    const id = tableIdRef.current;
    const current = tablesRef.current.find((t) => t.id === id)?.state ?? null;
    if (!id || !current) { selectTable(null); return; }
    if (current.phase === 'lobby' && current.hostId === userId) {
      await deleteDoc(refOf(roomId, id));
    }
    selectTable(null);
  }, [roomId, selectTable, userId]);

  const dissolve = useCallback(async () => {
    const id = tableIdRef.current;
    if (!id) { selectTable(null); return; }
    await deleteDoc(refOf(roomId, id));
    selectTable(null);
  }, [roomId, selectTable]);

  const runBot = useCallback(async (version: number, turn: number) => {
    const id = tableIdRef.current;
    if (!db || !id) return;
    const ref = refOf(roomId, id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists() ? fromDoc(snap.data() as Record<string, unknown>) : null;
      if (!current || current.phase !== 'playing') return;
      if (current.version !== version || current.turn !== turn) return;
      if (current.seats[turn]?.type !== 'bot') return;
      const next = playBotTurn(current);
      if (next.version === current.version) return;
      tx.set(ref, toDoc(next));
    });
  }, [roomId]);

  return { tables, table, tableId, selectTable, dispatch, createTable, closeTable, dissolve, runBot };
}
