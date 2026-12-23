'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { useBatakGame } from '@/hooks/useBatakGame';
import { seatOf } from '@/lib/games/batak/engine';
import type { BatakMode, BatakState } from '@/lib/games/batak/types';
import dynamic from 'next/dynamic';

/** three.js masası yalnızca bir masa açılınca indirilir; oda sayfası hafif kalır. */
const BatakTable = dynamic(() => import('./batak/BatakTable').then((m) => m.BatakTable), {
  ssr: false,
  loading: () => <div className="bk-table bk-loading"><span className="bk-spin" />Masa hazırlanıyor…</div>,
});

type Game = ReturnType<typeof useBatakGame>;
const ROUNDS = [3, 5, 7, 9, 11];
const bare = (n: string) => n.replace(/\s*\(Bot\)$/, '');
/** Bu hatalar sıra yarışından doğar; kullanıcıya göstermeye değmez. */
const QUIET = /Sıra sende değil|Şu an kart atılmıyor|Şu an ihale yok|İhale sırası sende değil/;

function ModePick({ mode, onMode }: { mode: BatakMode; onMode: (m: BatakMode) => void }) {
  return (
    <div className="bk-modes">
      <button type="button" className={mode === 'single' ? 'on' : ''} onClick={() => onMode('single')}>
        <span className="bk-mode-ico">♠</span>
        <b>Tekli</b>
        <small>Herkes kendi başına. İhaleyi alan en az söylediği kadar el almalı.</small>
      </button>
      <button type="button" className={mode === 'team' ? 'on' : ''} onClick={() => onMode('team')}>
        <span className="bk-mode-ico">♥♣</span>
        <b>Eşli</b>
        <small>Karşılıklı oturanlar ortak. Ortağınla birlikte ihaleyi tutturun.</small>
      </button>
    </div>
  );
}

function RoundsPick({ rounds, onRounds }: { rounds: number; onRounds: (n: number) => void }) {
  return (
    <div className="bk-rounds" role="radiogroup" aria-label="El sayısı">
      <small>El sayısı</small>
      <div>
        {ROUNDS.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rounds === n} className={rounds === n ? 'on' : ''} onClick={() => onRounds(n)}>{n}</button>
        ))}
      </div>
    </div>
  );
}

function phaseText(s: BatakState) {
  if (s.phase === 'lobby') return 'Oyuncu bekliyor';
  if (s.phase === 'finished') return 'Bitti';
  return `${s.round}/${s.totalRounds}. el`;
}

export function BatakGameLayer({ game, open }: { game: Game; open: boolean }) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const { tables, table, tableId, selectTable, dispatch, createTable, dissolve, tick, now } = game;
  const [mode, setMode] = useState<BatakMode>('single');
  const [rounds, setRounds] = useState(5);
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

  // Botların ve süre dolumlarının ilerlemesi: masadaki her istemci sırası gelince sunucuyu dürter.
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
    const at = table.phase === 'trickEnd' || table.phase === 'handEnd' ? table.nextAt : (table.botAt || table.deadline || Infinity);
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
    await dispatch({ type: 'begin', mode, rounds, fillBots: true });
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
    <div className={`op-layer bk-layer ${open ? '' : 'is-hidden'}`}>
      {!table ? (
        <>
          <header className="bk-head">
            <h1>Batak <em>Casino</em></h1>
            <span className="bk-head-sub">İhaleli · Tekli · Eşli</span>
          </header>
          <div className="bk-home">
            <section className="bk-hero">
              <div className="bk-hero-cards" aria-hidden>
                <span className="c1">A<i>♠</i></span><span className="c2">K<i>♥</i></span><span className="c3">Q<i>♦</i></span>
              </div>
              <h2>Yeşil çuhaya otur</h2>
              <p>Boş koltuklara bot oturur. Odadan biri gelince bir botun yerine geçip kaldığı yerden devam eder.</p>
              <ModePick mode={mode} onMode={setMode} />
              <RoundsPick rounds={rounds} onRounds={setRounds} />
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
                  const openSeat = s.seats.some((x) => x.type === 'open');
                  const bots = s.seats.map((x, i) => ({ x, i })).filter(({ x }) => x.type === 'bot');
                  const canSit = !mine && !myTable && s.phase !== 'lobby' && s.phase !== 'finished' && bots.length > 0;
                  return (
                    <li key={t.id} className={mine ? 'mine' : ''}>
                      <div className="bk-list-info">
                        <b>{host ? bare(host.name) : 'Masa'} masası</b>
                        <small>{s.mode === 'team' ? 'Eşli' : 'Tekli'} · {phaseText(s)}</small>
                        <div className="bk-list-seats">
                          {s.seats.map((x, i) => <span key={i} className={x.type}>{x.type === 'open' ? '·' : bare(x.name).slice(0, 1).toUpperCase()}</span>)}
                        </div>
                      </div>
                      <div className="bk-list-btns">
                        {canSit && (
                          <button type="button" className="bk-cta small" disabled={!!busy} onClick={() => sitAt(t.id, bots[0].i)}>Bot yerine otur</button>
                        )}
                        <button
                          type="button"
                          className={`bk-cta small ${canSit ? 'ghost' : ''}`}
                          onClick={async () => {
                            selectTable(t.id);
                            resume.current = false;
                            if (!mine && s.phase === 'lobby' && openSeat) await act({ type: 'join' });
                          }}
                        >
                          {mine ? 'Devam et' : s.phase === 'lobby' && openSeat ? 'Katıl' : 'İzle'}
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
        <BatakTable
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
              rounds={rounds}
              onMode={setMode}
              onRounds={setRounds}
              onStart={() => act({ type: 'begin', mode, rounds, fillBots: true })}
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

function Lobby({ s, userId, mode, rounds, onMode, onRounds, onStart, onSit, onLeave }: {
  s: BatakState; userId: string; mode: BatakMode; rounds: number;
  onMode: (m: BatakMode) => void; onRounds: (n: number) => void; onStart: () => void; onSit: () => void; onLeave: () => void;
}) {
  const host = s.hostId === userId;
  const seated = seatOf(s, userId) >= 0;
  const empty = s.seats.filter((x) => x.type === 'open').length;
  return (
    <div className="bk-lobby">
      <h3>{host ? 'Masan hazır' : 'Masada bekleniyor'}</h3>
      <p>{empty ? `${empty} koltuk boş. Odadakiler "Katıl" diyerek oturabilir.` : 'Masa doldu.'}</p>
      {host ? (
        <>
          <ModePick mode={mode} onMode={onMode} />
          <RoundsPick rounds={rounds} onRounds={onRounds} />
          <p className="bk-note">Eşli oyunda karşılıklı koltuklar ortaktır.</p>
          <div className="bk-actions">
            <button type="button" className="bk-cta" onClick={onStart}>{empty ? 'Boşlara bot koy ve başla' : 'Oyunu başlat'}</button>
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
