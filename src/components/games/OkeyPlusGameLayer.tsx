'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { useOkeyPlusGame } from '@/hooks/useOkeyPlusGame';
import { serverClock } from '@/hooks/useServerGame';
import { useOkeyPlusUi } from '@/providers/OkeyPlusProvider';
import type { OkeyPlusState } from '@/lib/games/okeyplus/types';
import { OkeyTable } from './okeyplus/OkeyTable';

export function OkeyPlusGameLayer({
  roomId,
  open,
  canClear = false,
  onClear,
}: {
  roomId: string;
  open: boolean;
  canClear?: boolean;
  onClear?: () => Promise<void>;
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.nickname || session?.user?.name || 'Oyuncu';
  const { tables, table, selectTable, dispatch, createTable, closeTable, dissolve, tick, handStale } =
    useOkeyPlusGame(roomId, userId);
  const resume = useRef(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [hands, setHands] = useState(11);
  const [fault, setFault] = useState<string | null>(null);
  const runBusy = async (label: string, job: () => Promise<void>) => {
    if (busy) return;
    setFault(null);
    setBusy(label);
    try { await job(); }
    catch (e) {
      const message = e instanceof Error ? e.message : 'Masa yanıt vermedi.';
      setFault(message);
      toast.error(message);
    }
    finally { setBusy(null); }
  };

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
    // Süreler sunucu saatine göre; bilgisayar saati kaymış olsa da doğru anda dürtülür.
    schedule(Math.max(0, deadline - serverClock()) + 150 + mySeat * 250);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [playing, mySeat, deadline, tableVersion, tick]);

  // Hamleler sırayla gider: hızlı iki tıklama (aç → at) birbirini ezmez, her biri bir öncekinin sonucunu görür.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [pending, setPending] = useState(0);
  const act = (action: Parameters<typeof dispatch>[0]) => {
    setPending((n) => n + 1);
    const run = queue.current.then(async () => {
      try { await dispatch(action); }
      catch (e) {
        const m = e instanceof Error ? e.message : 'Masa güncellenemedi.';
        if (!/El bitmedi|Sıra sende değil/.test(m)) toast.error(m);
      } finally {
        setPending((n) => Math.max(0, n - 1));
      }
    });
    queue.current = run;
    return run;
  };

  const mine = table?.seats.some((s) => s.userId === userId) ?? false;
  const host = table?.hostId === userId;
  const humans = table?.seats.filter((s) => s.type === 'human').length ?? 0;

  return (
    <div className={`op-layer ${open ? '' : 'is-hidden'}`}>
      {busy && (
        <div className="ok-busy" role="status">
          <div className="ok-busy-card">
            <span className="ok-busy-tiles" aria-hidden><i /><i /><i /></span>
            <b>{busy}</b>
          </div>
        </div>
      )}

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
          onSit={(id, seat) => runBusy('Koltuğa oturuluyor', async () => {
            selectTable(id);
            resume.current = false;
            await dispatch({ type: 'sit', name: userName, seat });
          })}
          onCreate={() => runBusy('Masa kuruluyor', () => createTable().then(() => {}))}
          canClear={canClear}
          onClear={onClear ? () => runBusy('Masalar dağıtılıyor', onClear) : undefined}
          busy={!!busy}
          fault={fault}
        />
      ) : table.phase === 'lobby' ? (
        /* ── Lobi: Bekleme Ekranı ── */
        <div className="ok-gate">
          <div className="ok-gate-card">
            <span className="ok-gate-kicker">101Kule</span>
            <h2>Oyuncu bekleniyor</h2>
            <p>{table.lastText}</p>
            <div className="ok-gate-list">
              {table.seats.map((s) => (
                <div key={s.seat} className={`ok-gate-row ${s.type === 'open' ? 'empty' : ''}`}>
                  <div className="ok-gate-who">
                    <span className={`ok-gate-ava ${s.type === 'bot' ? 'bot' : ''}`}>
                      {s.type === 'open' ? '·' : s.name.slice(0, 1).toUpperCase()}
                    </span>
                    <b>{s.type === 'open' ? 'Boş koltuk' : s.name}</b>
                  </div>
                  <span className={`ok-gate-status ${s.type === 'human' ? 'wait' : ''}`}>
                    {s.type === 'human' && s.userId === table.hostId ? 'Kuran' : s.type === 'human' ? 'Oyuncu' : s.type === 'bot' ? 'Bot' : 'Boş'}
                  </span>
                </div>
              ))}
            </div>
            {host && (
              <div className="ok-limits" role="radiogroup" aria-label="El sayısı">
                <span>Kaç el</span>
                {[3, 5, 7, 9, 11].map((n) => (
                  <button key={n} type="button" className={hands === n ? 'on' : ''} aria-checked={hands === n} onClick={() => setHands(n)}>{n}</button>
                ))}
              </div>
            )}
            <p>{hands} el oynanır. Elinde kalan puan ve cezalar artı yazılır. En düşük toplam kazanır.</p>
            {fault && <p className="ok-fault">{fault}</p>}
            <div className="ok-gate-actions">
              {!mine && (
                <button type="button" className="ok-gate-go" disabled={!!busy} onClick={() => runBusy('Masaya oturuluyor', () => act({ type: 'join', name: userName }).then(() => {}))}>
                  Masaya otur
                </button>
              )}
              {host && humans < 4 && (
                <button type="button" className="ok-gate-go" disabled={!!busy} onClick={() => runBusy('Taşlar dağıtılıyor', () => act({ type: 'begin', fillBots: true, hands }).then(() => {}))}>
                  Botla doldur ve başlat
                </button>
              )}
              {host && humans === 4 && (
                <button type="button" className="ok-gate-go" disabled={!!busy} onClick={() => runBusy('Taşlar dağıtılıyor', () => act({ type: 'begin', fillBots: false, hands }).then(() => {}))}>
                  Oyunu başlat
                </button>
              )}
              {mine && !host && (
                <button type="button" className="ok-gate-go ghost" disabled={!!busy} onClick={() => runBusy('Masadan kalkılıyor', () => act({ type: 'vacate' }).then(() => {}))}>
                  Kalk
                </button>
              )}
              <button
                type="button"
                className="ok-gate-go ghost"
                disabled={!!busy}
                onClick={() => runBusy(host ? 'Masa kaldırılıyor' : 'Listeye dönülüyor', async () => { resume.current = false; await closeTable(); })}
              >
                {host ? 'Masayı kaldır' : 'Listeye dön'}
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
          onDissolve={() => runBusy('Masa dağıtılıyor', () => dissolve().then(() => {}))}
          onAction={act}
          busy={pending > 0}
          stale={handStale}
        />
      )}
    </div>
  );
}

function TableList({
  tables,
  userId,
  onOpen,
  onSit,
  onCreate,
  canClear,
  onClear,
  busy,
  fault,
}: {
  tables: { id: string; state: OkeyPlusState }[];
  userId: string;
  onOpen: (id: string) => void;
  onSit: (id: string, seat: number) => void;
  onCreate: () => void;
  canClear?: boolean;
  onClear?: () => Promise<void>;
  busy?: boolean;
  fault?: string | null;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const myTable = tables.find((t) =>
    t.state.seats.some((s) => s.type === 'human' && s.userId === userId)
  );
  const noTables = tables.length === 0;

  return (
    <div className="ok-gate">
      <div className="ok-gate-card">
        <span className="ok-gate-kicker">101Kule</span>
        <h2>Açık masalar</h2>
        <p>Masa kur, arkadaşlarını bekle ya da kalan yerleri botla doldurup başlat.</p>
        <div className="ok-gate-list">
          <div className="ok-gate-row head">
            <span>Masa</span>
            <span>Durum</span>
            <span />
          </div>
          {tables.length === 0 && (
            <div className="ok-gate-empty">Bu odada henüz kurulu masa yok.</div>
          )}
          {tables.map(({ id, state }) => {
            const n = state.seats.filter((s) => s.type !== 'open').length;
            const hostName = state.seats.find((s) => s.userId === state.hostId)?.name || 'Masa';
            const isMine = state.seats.some((s) => s.userId === userId);
            const live = state.phase === 'playing';
            const status = state.phase === 'lobby'
              ? `Bekliyor · ${n}/4`
              : live
                ? `Oynanıyor · ${state.handNo}. el`
                : 'El bitti';
            const botSeat = !isMine && !myTable && state.phase !== 'lobby'
              ? state.seats.findIndex((s) => s.type === 'bot')
              : -1;
            return (
              <div key={id} className={`ok-gate-row ${isMine ? 'me' : ''}`}>
                <div className="ok-gate-who">
                  <span className="ok-gate-ava">{hostName.slice(0, 1).toUpperCase()}</span>
                  <b>{hostName}</b>
                </div>
                <span className={`ok-gate-status ${live ? 'live' : state.phase === 'lobby' ? 'wait' : ''}`}>{status}</span>
                <span className="ok-gate-btns">
                  {botSeat >= 0 && (
                    <button type="button" className="ok-gate-go" disabled={busy} onClick={() => onSit(id, botSeat)} title={`${state.seats[botSeat].name} yerine otur`}>
                      Bot yerine otur
                    </button>
                  )}
                  <button type="button" className={`ok-gate-go ${isMine ? '' : 'ghost'}`} disabled={busy} onClick={() => onOpen(id)}>
                    {isMine ? 'Masana dön' : state.phase === 'lobby' ? 'Katıl' : 'İzle'}
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        <div className="ok-gate-actions">
          {myTable ? (
            <button type="button" className="ok-gate-go" disabled={busy} onClick={() => onOpen(myTable.id)}>Masama dön</button>
          ) : (
            <button type="button" className="ok-gate-go" disabled={busy} onClick={onCreate}>Masa kur</button>
          )}
          {canClear && (
            <button
              type="button"
              className="ok-gate-go warn"
              disabled={busy || noTables}
              title={noTables ? 'Kapatılacak masa yok' : 'Açık masaları kapat'}
              onClick={() => setConfirmClear(true)}
            >
              Açık oyunları kapat
            </button>
          )}
        </div>
        {fault && <p className="ok-fault">{fault}</p>}
      </div>
      {confirmClear && (
        <div className="ok-overlay" role="dialog" aria-modal onClick={() => { if (!busy) setConfirmClear(false); }}>
          <div className="ok-modal small" onClick={(e) => e.stopPropagation()}>
            <span className="ok-modal-kicker">Masalar</span>
            <h2>Açık oyunları kapat</h2>
            <p>Bu odadaki bütün 101, LinkUp, Blackjack ve Batak masaları silinir. Devam edilsin mi?</p>
            <div className="ok-modal-actions">
              <button type="button" className="ok-cta ghost" disabled={busy} onClick={() => setConfirmClear(false)}>Vazgeç</button>
              <button
                type="button"
                className="ok-cta danger"
                disabled={busy}
                onClick={() => {
                  setConfirmClear(false);
                  onClear?.().catch((e) => toast.error(e instanceof Error ? e.message : 'Oyunlar kapatılamadı.'));
                }}
              >
                Hepsini kapat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
