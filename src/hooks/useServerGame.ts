'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameCall, serverClock, watchTables, type LiveReply } from '@/lib/games/live-client';
import { seatOf } from '@/lib/games/kule101/engine';
import { fromGameDoc, type GameKey } from '@/lib/games/kule101/persist';
import type { Tile } from '@/lib/games/kule101/tiles';
import type { Kule101Action, Kule101State } from '@/lib/games/kule101/types';

/** Herkese açık belgede eller kapalıdır (n: 0). Gerçek yüzde sayı ya da sahte okey vardır. */
function handIsOpen(hand?: Tile[]) {
  return !!hand?.some((t) => t.fake || t.n > 0);
}

export { serverClock };

export interface RoomTable {
  id: string;
  rev: number;
  state: Kule101State;
  /** Her koltuğun eli en son hangi sürümde değişti. */
  handVer?: number[];
}

interface ApiOut extends LiveReply {
  tableId?: string;
  state?: Kule101State | null;
  advanced?: boolean;
  removed?: boolean;
}

const call = (body: Record<string, unknown>) => gameCall<ApiOut>('/api/games/kule101', body);

export function useServerGame(game: GameKey, roomId: string, userId: string) {
  const [tables, setTables] = useState<RoomTable[]>([]);
  const [tableId, setTableId] = useState<string | null>(null);
  const tableIdRef = useRef<string | null>(null);
  /** Sunucudan gelen, kendi elimin açık olduğu görünüm. */
  const [view, setView] = useState<{ tableId: string; state: Kule101State } | null>(null);
  const [held, setHeld] = useState<RoomTable | null>(null);
  const fetching = useRef(false);
  /** Süren hamle sayısı: yanıtı elimi zaten getirecek, ayrıca istemek boşuna okuma olur. */
  const acting = useRef(0);

  useEffect(() => {
    if (!roomId) return;
    return watchTables(roomId, game, (rows) => {
      const next = rows.flatMap((d) => {
        const state = fromGameDoc(d.doc, game);
        return state ? [{ id: d.id, rev: d.rev, state, handVer: Array.isArray(d.doc.handVer) ? d.doc.handVer as number[] : undefined }] : [];
      });
      next.sort((a, b) => (a.state.phase === 'lobby' ? 0 : 1) - (b.state.phase === 'lobby' ? 0 : 1));
      setTables(next);
    });
  }, [roomId, game]);

  const selectTable = useCallback((id: string | null) => {
    tableIdRef.current = id;
    setTableId(id);
    setView(null);
  }, []);

  const publicRow = tables.find((t) => t.id === tableId);
  const publicTable = publicRow?.state
    ?? (held?.id === tableId ? held.state : null);
  const ownView = view && view.tableId === tableId ? view.state : null;

  // Koltuğu en yeni duruma göre bul: bot yerine oturunca açık belge biraz geç gelir.
  const freshest = ownView && publicTable && ownView.version >= publicTable.version ? ownView : publicTable;
  const mine = freshest && userId ? seatOf(freshest, userId) : -1;
  const ownHand = mine >= 0 ? ownView?.hands[mine] : undefined;
  const handReady = handIsOpen(ownHand) && (ownView?.dealId ?? 0) === (publicTable?.dealId ?? 0);

  // Elimin içeriği en son bu sürümde değişti. Başkalarının hamlesi elimi değiştirmez,
  // o yüzden her hamlede değil, yalnızca bu sürüm ilerleyince sunucudan istenir.
  const handVersion = mine >= 0 && publicTable ? publicRow?.handVer?.[mine] ?? publicTable.version : 0;
  const wantVersion = useRef(0);
  useEffect(() => {
    wantVersion.current = handVersion;
  }, [handVersion]);
  // Kapalı genel bakış yetmez; kendi elin açık hali gelene kadar sunucudan iste.
  // Bir istek sürerken elim yine değişirse istek bitince yeniden sorulur; el asla eski kalmaz.
  useEffect(() => {
    if (!roomId || !tableId || !userId || mine < 0) return;
    if (handReady && ownView && ownView.version >= handVersion) return;
    let stop = false;
    let again = 0;
    const run = () => {
      if (stop) return;
      if (fetching.current || acting.current) {
        window.clearTimeout(again);
        again = window.setTimeout(run, 250);
        return;
      }
      fetching.current = true;
      call({ game, roomId, tableId, op: 'view' })
        .then((out) => {
          // Efekt yeniden kurulmuş olsa da gelen görünüm işe yarar; sürüm kontrolü eskisini zaten eler.
          if (!out.state || tableIdRef.current !== tableId) return;
          const got = out.state;
          setView((prev) => {
            if (prev && prev.tableId === tableId && prev.state.version > got.version) return prev;
            const nextSeat = seatOf(got, userId);
            const prevSeat = prev && prev.tableId === tableId ? seatOf(prev.state, userId) : -1;
            const nextOpen = nextSeat >= 0 && handIsOpen(got.hands[nextSeat]);
            const prevOpen = prevSeat >= 0 && prev ? handIsOpen(prev.state.hands[prevSeat]) : false;
            const sameDeal = !!prev && (prev.state.dealId ?? 0) === (got.dealId ?? 0);
            if (prevOpen && !nextOpen && sameDeal) return prev;
            return { tableId, state: got };
          });
          if (!stop && got.version < wantVersion.current) {
            window.clearTimeout(again);
            again = window.setTimeout(run, 120);
          }
        })
        .catch(() => {})
        .finally(() => { fetching.current = false; });
    };
    run();
    // El hazır olsa da sürüm gerideyken istek düşerse (ağ, kota) yeniden denenir; yoksa el eski kalır, hamle kilitlenir.
    const id = window.setInterval(run, handReady ? 1500 : 2500);
    return () => { stop = true; window.clearInterval(id); window.clearTimeout(again); };
  }, [game, roomId, tableId, userId, mine, handReady, ownView, handVersion]);

  const table = useMemo<Kule101State | null>(() => {
    if (!publicTable) return null;
    if (mine < 0) return publicTable;
    const open = ownView?.hands[mine];
    const sameDeal = !!ownView && (ownView.dealId ?? 0) === (publicTable.dealId ?? 0);
    if (!ownView || !handIsOpen(open) || !sameDeal) return publicTable;
    if (ownView.version >= publicTable.version) return ownView;
    return { ...publicTable, hands: publicTable.hands.map((h, i) => (i === mine ? (open ?? []) : h)) };
  }, [publicTable, ownView, mine]);

  /** Elim sunucuda değişti ama yenisi henüz gelmedi: o ana kadar hamle bekletilir. */
  const handStale = !!table && mine >= 0 && !!ownView && ownView.version < handVersion;

  const dispatch = useCallback(async (action: Kule101Action) => {
    const id = tableIdRef.current;
    if (!id) throw new Error('Masa seçili değil.');
    acting.current += 1;
    const out = await call({ game, roomId, tableId: id, op: 'act', action }).finally(() => { acting.current -= 1; });
    if (out.removed) {
      selectTable(null);
      return out;
    }
    const got = out.state;
    if (got && tableIdRef.current === id) {
      setView((prev) => (prev && prev.tableId === id && prev.state.version > got.version ? prev : { tableId: id, state: got }));
    }
    return out;
  }, [game, roomId, selectTable]);

  const createTable = useCallback(async () => {
    const out = await call({ game, roomId, op: 'create' });
    if (!out.tableId || !out.state) throw new Error('Masa kurulamadı.');
    setHeld({ id: out.tableId, rev: 0, state: out.state });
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

  return { tables, table, tableId, selectTable, dispatch, createTable, closeTable, dissolve, tick, handStale };
}
