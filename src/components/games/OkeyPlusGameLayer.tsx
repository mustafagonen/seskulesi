'use client';

import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { useOkeyPlusGame } from '@/hooks/useOkeyPlusGame';
import { useOkeyPlusUi } from '@/providers/OkeyPlusProvider';
import type { OkeyPlusState } from '@/lib/games/okeyplus/types';
import { OkeyTable } from './okeyplus/OkeyTable';

export function OkeyPlusGameLayer({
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
  const { tables, table, selectTable, dispatch, createTable, closeTable, dissolve, runBot } =
    useOkeyPlusGame(roomId, userId);
  const resume = useRef(true);

  // Odaya dönüldüğünde aktif masayı otomatik seç
  useEffect(() => {
    if (!open) { resume.current = true; return; }
    if (!resume.current || !userId) return;
    const mine = tables.find((t) => t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
    const playing = tables.find((t) => t.state.phase === 'playing' && t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
    const seat = playing || mine;
    if (!seat) return;
    selectTable(seat.id);
    resume.current = false;
  }, [open, selectTable, tables, userId]);

  // Bot sırası
  useEffect(() => {
    if (!table || table.phase !== 'playing') return;
    const seat = table.seats[table.turn];
    const deadline = table.turnDeadline || 0;
    const budget = seat?.type === 'bot' ? 2500 : 30000;
    const wait = deadline > 0 ? Math.max(0, deadline - Date.now()) : budget;
    const version = table.version;
    const turn = table.turn;
    const mine = seat?.userId === userId;
    const t = window.setTimeout(() => {
      if (seat?.type === 'bot') runBot(version, turn).catch(() => {});
      else if (mine) dispatch({ type: 'hurry' }).catch(() => {});
    }, wait);
    return () => window.clearTimeout(t);
  }, [dispatch, runBot, table, userId]);

  const act = async (action: Parameters<typeof dispatch>[0]) => {
    try { await dispatch(action); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Masa güncellenemedi.'); }
  };

  const mine = table?.seats.some((s) => s.userId === userId) ?? false;
  const host = table?.hostId === userId;
  const humans = table?.seats.filter((s) => s.type === 'human').length ?? 0;

  return (
    <div className={`op-layer ${open ? '' : 'is-hidden'}`}>
      <button type="button" className="op-close" onClick={onClose} aria-label="Masayı küçült">
        <X size={16} />
      </button>

      {!table ? (
        /* ── Masa Listesi ── */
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
            try { await createTable(userName); }
            catch (e) { toast.error(e instanceof Error ? e.message : 'Masa kurulamadı.'); }
          }}
        />
      ) : table.phase === 'lobby' ? (
        /* ── Lobi: Bekleme Ekranı ── */
        <div className="op-lobby">
          <div className="op-lobby-card">
            <div className="op-lobby-icon">🎲</div>
            <p className="op-lobby-subtitle">101Kule</p>
            <h2 className="op-lobby-title">Oyuncu Bekleniyor</h2>
            <p className="op-lobby-hint">{table.lastText}</p>

            <ul className="op-seats-list">
              {table.seats.map((s) => (
                <li key={s.seat} className={`op-seat-row ${s.type}`}>
                  <span className="op-seat-row-icon">
                    {s.type === 'human' ? '👤' : s.type === 'bot' ? '🤖' : '⬜'}
                  </span>
                  <span className="op-seat-row-name">
                    {s.type === 'open' ? 'Boş Koltuk' : s.name}
                  </span>
                  {s.type === 'human' && s.userId === table.hostId && (
                    <span className="op-seat-row-tag">Kuran</span>
                  )}
                  {s.type === 'human' && s.userId !== table.hostId && (
                    <span className="op-seat-row-tag player">Oyuncu</span>
                  )}
                </li>
              ))}
            </ul>

            <div className="op-lobby-actions">
              {!mine && (
                <button type="button" className="op-lobby-btn primary" onClick={() => act({ type: 'join', name: userName })}>
                  Masaya Otur
                </button>
              )}
              {host && humans < 4 && (
                <button type="button" className="op-lobby-btn primary" onClick={() => act({ type: 'begin', fillBots: true })}>
                  🤖 Botla Doldur ve Başlat
                </button>
              )}
              {host && humans === 4 && (
                <button type="button" className="op-lobby-btn primary" onClick={() => act({ type: 'begin', fillBots: false })}>
                  Oyunu Başlat
                </button>
              )}
              {mine && !host && (
                <button type="button" className="op-lobby-btn ghost" onClick={() => act({ type: 'vacate' })}>
                  Kalk
                </button>
              )}
              <button
                type="button"
                className="op-lobby-btn ghost"
                onClick={() => { resume.current = false; closeTable().catch(() => {}); }}
              >
                {host ? 'Masayı Kaldır' : 'Listeye Dön'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* ── Oyun Masası ── */
        <OkeyTable
          state={table}
          userId={userId}
          userName={userName}
          onNewTable={() => { resume.current = false; selectTable(null); }}
          onDissolve={async () => {
            try { await dissolve(); }
            catch (e) { toast.error(e instanceof Error ? e.message : 'Masa dağıtılamadı.'); }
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
  tables: { id: string; state: OkeyPlusState }[];
  userId: string;
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  const myTable = tables.find((t) =>
    t.state.seats.some((s) => s.type === 'human' && s.userId === userId)
  );

  return (
    <div className="op-lobby">
      <div className="op-lobby-card">
        <div className="op-lobby-icon">🎲</div>
        <p className="op-lobby-subtitle">101Kule</p>
        <h2 className="op-lobby-title">Açık Masalar</h2>
        <p className="op-lobby-hint">
          Masa kur, arkadaşlarını bekle ya da kalan yerleri botla doldurup başlat.
        </p>

        <ul className="op-table-list">
          {tables.length === 0 && (
            <li className="op-table-empty">Bu odada henüz kurulu masa yok.</li>
          )}
          {tables.map(({ id, state }) => {
            const n = state.seats.filter((s) => s.type === 'human').length;
            const hostName = state.seats.find((s) => s.userId === state.hostId)?.name || 'Masa';
            const isMine = state.seats.some((s) => s.userId === userId);
            return (
              <li key={id} className="op-table-row">
                <div className="op-table-row-info">
                  <b>{hostName}</b>
                  <span>
                    {state.phase === 'lobby'
                      ? `Bekliyor · ${n}/4 oyuncu`
                      : state.phase === 'playing'
                        ? `Oynanıyor · ${state.handNo}. el`
                        : 'El bitti'}
                  </span>
                </div>
                <button type="button" className="op-table-join-btn" onClick={() => onOpen(id)}>
                  {isMine ? 'Masana Dön' : state.phase === 'lobby' ? 'Katıl' : 'İzle'}
                </button>
              </li>
            );
          })}
        </ul>

        {myTable ? (
          <button type="button" className="op-lobby-btn primary" onClick={() => onOpen(myTable.id)}>
            Masama Dön
          </button>
        ) : (
          <button type="button" className="op-lobby-btn primary" onClick={onCreate}>
            + Masa Kur
          </button>
        )}
      </div>
    </div>
  );
}
