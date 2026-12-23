'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { usePokerGame } from '@/hooks/usePokerGame';
import { bare, CASH_BLINDS, CASH_BUYIN, seatOf, TOUR_STACK } from '@/lib/games/poker/engine';
import type { PokerMode, PokerState } from '@/lib/games/poker/types';

/** three.js masası yalnızca bir masa açılınca indirilir; oda sayfası hafif kalır. */
const PokerTable = dynamic(() => import('./poker/PokerTable').then((m) => m.PokerTable), {
  ssr: false,
  loading: () => <div className="bk-table bk-loading"><span className="bk-spin" />Masa hazırlanıyor…</div>,
});

type Game = ReturnType<typeof usePokerGame>;
const SIZES = [2, 3, 4, 5, 6];
/** Bu hatalar sıra yarışından doğar; kullanıcıya göstermeye değmez. */
const QUIET = /Sıra sende değil|Şu an bahis turu yok/;

function ModePick({ mode, onMode }: { mode: PokerMode; onMode: (m: PokerMode) => void }) {
  return (
    <div className="bk-modes">
      <button type="button" className={mode === 'cash' ? 'on' : ''} onClick={() => onMode('cash')}>
        <span className="bk-mode-ico">♦</span>
        <b>Nakit oyun</b>
        <small>Körler {CASH_BLINDS[0]}/{CASH_BLINDS[1]}, herkes {CASH_BUYIN.toLocaleString('tr-TR')} fişle oturur. Fişi biten yeniden alır; kâr/zarar tutulur.</small>
      </button>
      <button type="button" className={mode === 'tournament' ? 'on' : ''} onClick={() => onMode('tournament')}>
        <span className="bk-mode-ico">♛</span>
        <b>Turnuva</b>
        <small>{TOUR_STACK.toLocaleString('tr-TR')} fişle başla, körler her 8 elde yükselir. Fişi biten elenir; son kalan kazanır.</small>
      </button>
    </div>
  );
}

function SizePick({ size, onSize }: { size: number; onSize: (n: number) => void }) {
  return (
    <div className="bk-rounds" role="radiogroup" aria-label="Masa büyüklüğü">
      <small>Oyuncu</small>
      <div>
        {SIZES.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={size === n} className={size === n ? 'on' : ''} onClick={() => onSize(n)}>{n}</button>
        ))}
      </div>
    </div>
  );
}

function phaseText(s: PokerState) {
  if (s.phase === 'lobby') return 'Oyuncu bekliyor';
  if (s.phase === 'finished') return 'Bitti';
  return `${s.mode === 'cash' ? 'Nakit' : 'Turnuva'} · ${s.sb}/${s.bb} · El #${s.handNo}`;
}

export function PokerGameLayer({ game, open }: { game: Game; open: boolean }) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const { tables, table, tableId, selectTable, dispatch, createTable, dissolve, tick, now } = game;
  const [mode, setMode] = useState<PokerMode>('cash');
  const [size, setSize] = useState(6);
  const [busy, setBusy] = useState('');
  const resume = useRef(true);

  // Katman açılınca oturduğum masaya geri dön.
  useEffect(() => {
    if (!open) { resume.current = true; return; }
    if (!resume.current || !userId) return;
    const mine = tables.find((t) => seatOf(t.state, userId) >= 0 && t.state.phase !== 'finished');
    if (!mine) return;
    selectTable(mine.id);
    resume.current = false;
  }, [open, tables, selectTable, userId]);

  const mySeat = table && userId ? seatOf(table, userId) : -1;
  const live = !!table && table.phase !== 'lobby' && table.phase !== 'finished';
  const version = table?.version ?? 0;

  // Botların ve süre dolumlarının ilerlemesi: masadaki her istemci zamanı gelince sunucuyu dürter.
  useEffect(() => {
    if (!live || !table || mySeat < 0) return;
    let stopped = false;
    let timer = 0;
    const schedule = (delay: number) => {
      timer = window.setTimeout(async () => {
        if (stopped) return;
        try {
          const moved = await tick();
          if (!moved && !stopped) schedule(900);
        } catch {
          if (!stopped) schedule(3000);
        }
      }, delay);
    };
    const at = table.phase === 'deal' || table.phase === 'handEnd' ? table.nextAt : (table.botAt || table.deadline || Infinity);
    if (!Number.isFinite(at)) return;
    schedule(Math.max(0, at - now()) + 120 + mySeat * 220);
    return () => { stopped = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, mySeat, version, tick, now]);

  // Hamleler sırayla gider; biri bitmeden ikincisi gönderilmez.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const act = useCallback((action: { type: string; [k: string]: unknown }) => {
    const run = chain.current.then(async () => {
      try { await dispatch(action); return true; }
      catch (e) {
        const m = e instanceof Error ? e.message : 'Hamle uygulanamadı.';
        if (!QUIET.test(m)) toast.error(m);
        return false;
      }
    });
    chain.current = run;
    return run;
  }, [dispatch]);

  const withBusy = async (label: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(label);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : 'İşlem yapılamadı.'); } finally { setBusy(''); }
  };

  const quick = () => withBusy('Masa kuruluyor', async () => {
    await createTable();
    await dispatch({ type: 'begin', mode, size, fillBots: true });
  });

  const leave = async () => {
    if (!table) return;
    const host = table.hostId === userId;
    const humans = table.seats.filter((s) => s.type === 'human').length;
    try {
      if ((table.phase === 'lobby' && host && humans === 1) || (table.phase === 'finished' && humans === 1 && mySeat >= 0)) await dissolve();
      else { if (mySeat >= 0) await dispatch({ type: 'leave' }); selectTable(null); }
    } catch { selectTable(null); }
  };

  const takeSeat = (seat: number) => act({ type: 'sit', seat });

  const sitAt = (id: string, seat: number) => withBusy('Koltuğa oturuluyor', async () => {
    selectTable(id);
    resume.current = false;
    await dispatch({ type: 'sit', seat });
  });

  const myTable = tables.find((t) => seatOf(t.state, userId) >= 0 && t.state.phase !== 'finished');

  return (
    <div className={`op-layer bk-layer pk-layer ${open ? '' : 'is-hidden'}`}>
      {!table ? (
        <>
          <header className="bk-head">
            <h1>Kule <em>Poker</em></h1>
            <span className="bk-head-sub">Texas Hold&apos;em · No Limit</span>
          </header>
          <div className="bk-home">
            <section className="bk-hero pk-hero">
              <div className="bk-hero-cards" aria-hidden>
                <span className="c1">A<i>♠</i></span><span className="c2">A<i>♥</i></span>
              </div>
              <h2>Fişlerini koy, blöfünü yap</h2>
              <p>Boş koltuklara karakterli botlar oturur: kimi sıkı oynar, kimi blöfsüz duramaz. Odadan biri gelince bir botun yerine fişleriyle geçer.</p>
              <ModePick mode={mode} onMode={setMode} />
              <SizePick size={size} onSize={setSize} />
              <div className="bk-actions">
                <button type="button" className="bk-cta" disabled={!!busy} onClick={quick}>{busy === 'Masa kuruluyor' ? 'Masa kuruluyor…' : 'Botlarla hemen başla'}</button>
                <button type="button" className="bk-cta ghost" disabled={!!busy} onClick={() => withBusy('Masa kuruluyor', createTable)}>Arkadaşlarla masa kur</button>
              </div>
            </section>

            <section className="bk-list-card">
              <h2>Odadaki masalar</h2>
              {tables.length === 0 && <p className="bk-empty">Henüz masa yok. İlk masayı sen kur.</p>}
              <ul className="bk-list">
                {tables.map((t) => {
                  const s = t.state;
                  const mine = seatOf(s, userId) >= 0;
                  const host = s.seats.find((x) => x.userId === s.hostId);
                  const openSeat = s.seats.findIndex((x) => x.type === 'open');
                  const bots = s.seats.map((x, i) => ({ x, i })).filter(({ x }) => x.type === 'bot' && !x.out);
                  const running = s.phase !== 'lobby' && s.phase !== 'finished';
                  const botSit = !mine && !myTable && running && bots.length > 0;
                  const cashSit = !mine && !myTable && running && s.mode === 'cash' && openSeat >= 0;
                  return (
                    <li key={t.id} className={mine ? 'mine' : ''}>
                      <div className="bk-list-info">
                        <b>{host ? bare(host.name) : 'Masa'} masası</b>
                        <small>{phaseText(s)}</small>
                        <div className="bk-list-seats">
                          {s.seats.map((x, i) => <span key={i} className={x.type}>{x.type === 'open' ? '·' : bare(x.name).slice(0, 1).toUpperCase()}</span>)}
                        </div>
                      </div>
                      <div className="bk-list-btns">
                        {cashSit && <button type="button" className="bk-cta small" disabled={!!busy} onClick={() => sitAt(t.id, openSeat)}>Boş koltuğa otur</button>}
                        {botSit && !cashSit && <button type="button" className="bk-cta small" disabled={!!busy} onClick={() => sitAt(t.id, bots[0].i)}>Bot yerine otur</button>}
                        <button
                          type="button"
                          className={`bk-cta small ${botSit || cashSit ? 'ghost' : ''}`}
                          onClick={async () => {
                            selectTable(t.id);
                            resume.current = false;
                            if (!mine && s.phase === 'lobby' && openSeat >= 0) await act({ type: 'join' });
                          }}
                        >
                          {mine ? 'Devam et' : s.phase === 'lobby' && openSeat >= 0 ? 'Katıl' : 'İzle'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </>
      ) : (
        <PokerTable
          key={tableId ?? ''}
          state={table}
          userId={userId}
          now={now}
          active={open}
          onAction={act}
          onBack={() => selectTable(null)}
          onLeave={leave}
          onTakeSeat={takeSeat}
          lobby={table.phase === 'lobby' ? (
            <Lobby
              s={table}
              userId={userId}
              mode={mode}
              size={size}
              onMode={setMode}
              onSize={setSize}
              onStart={() => act({ type: 'begin', mode, size, fillBots: true })}
              onSit={() => act({ type: 'sit' })}
              onLeave={leave}
            />
          ) : null}
        />
      )}
      {busy && <div className="bk-busy"><span className="bk-spin" />{busy}…</div>}
    </div>
  );
}

function Lobby({ s, userId, mode, size, onMode, onSize, onStart, onSit, onLeave }: {
  s: PokerState; userId: string; mode: PokerMode; size: number;
  onMode: (m: PokerMode) => void; onSize: (n: number) => void; onStart: () => void; onSit: () => void; onLeave: () => void;
}) {
  const host = s.hostId === userId;
  const seated = seatOf(s, userId) >= 0;
  const humans = s.seats.filter((x) => x.type === 'human').length;
  const empty = s.seats.filter((x) => x.type === 'open').length;
  const bots = Math.max(0, Math.max(size, humans) - humans);
  return (
    <div className="bk-lobby">
      <h3>{host ? 'Masan hazır' : 'Masada bekleniyor'}</h3>
      <p>{humans} oyuncu oturdu. {empty ? 'Odadakiler "Katıl" diyerek oturabilir.' : 'Masa doldu.'}</p>
      {host ? (
        <>
          <ModePick mode={mode} onMode={onMode} />
          <SizePick size={size} onSize={onSize} />
          <p className="bk-note">{bots ? `Başlayınca ${bots} bot oturur.` : 'Masa yalnızca oyunculardan oluşur.'}</p>
          <div className="bk-actions">
            <button type="button" className="bk-cta" onClick={onStart}>Oyunu başlat</button>
            <button type="button" className="bk-cta ghost" onClick={onLeave}>Masayı kapat</button>
          </div>
        </>
      ) : (
        <div className="bk-actions">
          <span className="bk-note">Oyunu masayı kuran başlatır.</span>
          {!seated && empty > 0 && <button type="button" className="bk-cta" onClick={onSit}>Masaya otur</button>}
          <button type="button" className="bk-cta ghost" onClick={onLeave}>Ayrıl</button>
        </div>
      )}
    </div>
  );
}
