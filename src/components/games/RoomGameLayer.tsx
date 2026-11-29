'use client';

import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { useRoomGame } from '@/hooks/useRoomGame';
import type { Kule101State } from '@/lib/games/kule101/types';
import { Kule101Table } from './kule101/Kule101Table';

export function RoomGameLayer({
  roomId,
  open,
  onClose,
}: {
  roomId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.nickname || session?.user?.name || 'Oyuncu';
  const { tables, table, selectTable, dispatch, createTable, closeTable, dissolve, tick } = useRoomGame(roomId, userId);
  const resume = useRef(true);

  useEffect(() => {
    if (!open) {
      resume.current = true;
      return;
    }
    if (!resume.current || !userId) return;
    const mine = tables.find((t) => t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
    const playing = tables.find((t) => t.state.phase === 'playing' && t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
    const seat = playing || mine;
    if (!seat) return;
    selectTable(seat.id);
    resume.current = false;
  }, [open, selectTable, tables, userId]);

  // Süre ve bot sırası sunucuda işlenir. Masadaki her insan oyuncu, süre dolunca sunucuyu dürter;
  // aynı anda gelen çağrılardan yalnızca biri hamle yapar, diğerleri etkisiz kalır.
  const mySeat = table ? table.seats.findIndex((s) => s.type === 'human' && s.userId === userId) : -1;
  const playing = table?.phase === 'playing';
  const deadline = table?.turnDeadline || 0;
  const tableVersion = table?.version ?? 0;
  useEffect(() => {
    if (!playing || mySeat < 0) return;
    let stopped = false;
    let timer = 0;
    const schedule = (delay: number) => {
      timer = window.setTimeout(async () => {
        if (stopped) return;
        try {
          const moved = await tick();
          if (!moved && !stopped) schedule(900);
        } catch {
          if (!stopped) schedule(2500);
        }
      }, delay);
    };
    schedule(Math.max(0, deadline - Date.now()) + 150 + mySeat * 250);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [playing, mySeat, deadline, tableVersion, tick]);

  const act = async (action: Parameters<typeof dispatch>[0]) => {
    try {
      await dispatch(action);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Masa güncellenemedi.');
    }
  };

  const mine = table?.seats.some((s) => s.userId === userId) ?? false;
  const host = table?.hostId === userId;
  const humans = table?.seats.filter((s) => s.type === 'human').length ?? 0;

  return (
    <div className={`k101-layer ${open ? '' : 'is-hidden'}`}>
      <button type="button" className="k101-close" onClick={onClose} aria-label="Masayı küçült">
        <X size={16} />
      </button>
      {!table ? (
        <TableList
          tables={tables}
          userId={userId}
          onOpen={async (id) => {
            selectTable(id);
            const row = tables.find((t) => t.id === id);
            const seated = row?.state.seats.some((s) => s.userId === userId);
            if (row?.state.phase === 'lobby' && !seated) await act({ type: 'join', name: userName });
          }}
          onCreate={async () => {
            try {
              await createTable();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Masa kurulamadı.');
            }
          }}
        />
      ) : table.phase === 'lobby' ? (
        <div className="k101-lobby">
          <div className="k101-lobby-card k101-wait">
            <p>Kule101 masası</p>
            <h2>{humans}/4 oyuncu</h2>
            <span className="k101-invite-sub">{table.lastText}</span>
            <ul className="k101-seats">
              {table.seats.map((s) => (
                <li key={s.seat} className={s.type}>
                  <b>{s.type === 'open' ? 'Boş koltuk' : s.name}</b>
                  <span>{s.type === 'human' ? (s.userId === table.hostId ? 'Kuran' : 'Oyuncu') : 'Bekleniyor'}</span>
                </li>
              ))}
            </ul>
            <div className="k101-wait-actions">
              {!mine && (
                <button type="button" className="k101-invite-go primary" onClick={() => act({ type: 'join', name: userName })}>
                  Masaya otur
                </button>
              )}
              {host && humans < 4 && (
                <button type="button" className="k101-invite-go primary" onClick={() => act({ type: 'begin', fillBots: true })}>
                  Kalanları botla doldur ve başla
                </button>
              )}
              {host && humans === 4 && (
                <button type="button" className="k101-invite-go primary" onClick={() => act({ type: 'begin', fillBots: false })}>
                  Başlat
                </button>
              )}
              {mine && !host && (
                <button type="button" className="k101-invite-go ghost" onClick={() => act({ type: 'vacate' })}>
                  Kalk
                </button>
              )}
              <button type="button" className="k101-invite-go ghost" onClick={() => { resume.current = false; closeTable().catch(() => {}); }}>
                {host ? 'Masayı kaldır' : 'Listeye dön'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <Kule101Table
          state={table}
          userId={userId}
          userName={userName}
          onNewTable={() => { resume.current = false; selectTable(null); }}
          onDissolve={async () => {
            try {
              await dissolve();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Masa dağıtılamadı.');
            }
          }}
          onAction={act}
        />
      )}
    </div>
  );
}

function TableList({
  tables,
  userId,
  onOpen,
  onCreate,
}: {
  tables: { id: string; state: Kule101State }[];
  userId: string;
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  return (
    <div className="k101-lobby">
      <div className="k101-lobby-card k101-wait">
        <p>Kule101</p>
        <h2>Açık masalar</h2>
        <span className="k101-invite-sub">Masa kur, gerçek oyuncuları bekle ya da kalan yerleri botla doldurup başlat.</span>
        <ul className="k101-table-list">
          {tables.length === 0 && <li className="empty">Bu odada kurulu masa yok.</li>}
          {tables.map(({ id, state }) => {
            const n = state.seats.filter((s) => s.type === 'human').length;
            const mine = state.seats.some((s) => s.userId === userId);
            const host = state.seats.find((s) => s.userId === state.hostId)?.name || 'Masa';
            return (
              <li key={id}>
                <div>
                  <b>{host}</b>
                  <span>{state.phase === 'lobby' ? `Bekliyor · ${n}/4` : state.phase === 'playing' ? `Oynanıyor · el ${state.handNo}` : 'El bitti'}</span>
                </div>
                <button type="button" onClick={() => onOpen(id)}>{mine ? 'Masana dön' : state.phase === 'lobby' ? 'Katıl' : 'Gir'}</button>
              </li>
            );
          })}
        </ul>
        {tables.some((t) => t.state.seats.some((s) => s.type === 'human' && s.userId === userId)) ? (
          <button
            type="button"
            className="k101-invite-go primary"
            onClick={() => {
              const mine = tables.find((t) => t.state.phase === 'playing' && t.state.seats.some((s) => s.userId === userId && s.type === 'human'))
                || tables.find((t) => t.state.seats.some((s) => s.userId === userId && s.type === 'human'));
              if (mine) onOpen(mine.id);
            }}
          >
            Masana dön
          </button>
        ) : (
          <button type="button" className="k101-invite-go primary" onClick={onCreate}>Masa kur</button>
        )}
      </div>
    </div>
  );
}
