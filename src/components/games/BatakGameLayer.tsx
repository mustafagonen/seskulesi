'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { ChevronLeft } from 'lucide-react';
import type { useBatakGame } from '@/hooks/useBatakGame';
import { seatOf } from '@/lib/games/batak/engine';
import type { BatakMode } from '@/lib/games/batak/types';
import { BatakTable } from './batak/BatakTable';

type Game = ReturnType<typeof useBatakGame>;
const ROUNDS = [3, 5, 7, 9, 11];

function ModeCards({ mode, onMode }: { mode: BatakMode; onMode: (m: BatakMode) => void }) {
  return (
    <div className="bt-modes">
      <button type="button" className={`bt-mode ${mode === 'single' ? 'on' : ''}`} onClick={() => onMode('single')}>
        <b>Tekli Batak</b><span>4 oyuncu, herkes kendi başına. İhaleyi alan 13 elden en az ihale kadarını almalı.</span>
      </button>
      <button type="button" className={`bt-mode ${mode === 'team' ? 'on' : ''}`} onClick={() => onMode('team')}>
        <b>Eşli Batak</b><span>Karşılıklı oturan iki takım. Ortağınla birlikte ihale sayısına ulaşın.</span>
      </button>
    </div>
  );
}

function RoundsPicker({ rounds, onRounds }: { rounds: number; onRounds: (n: number) => void }) {
  return (
    <div className="bt-rounds" role="radiogroup" aria-label="El sayısı">
      <small>El sayısı</small>
      {ROUNDS.map((n) => (
        <button key={n} type="button" role="radio" aria-checked={rounds === n} className={rounds === n ? 'on' : ''} onClick={() => onRounds(n)}>{n}</button>
      ))}
    </div>
  );
}

export function BatakGameLayer({ game, open, onClose }: { game: Game; open: boolean; onClose: () => void }) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const { tables, table, selectTable, dispatch, createTable, dissolve, tick, now } = game;
  const [mode, setMode] = useState<BatakMode>('single');
  const [rounds, setRounds] = useState(5);
  const [busy, setBusy] = useState(false);
  const resume = useRef(true);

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
    schedule(Math.max(0, at - now()) + 150 + mySeat * 240);
    return () => { stopped = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, mySeat, version, tick, now]);

  const act = useCallback(async (action: { type: string; [k: string]: unknown }) => {
    try { await dispatch(action); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Hamle uygulanamadı.'); }
  }, [dispatch]);

  const quick = async (m: BatakMode) => {
    if (busy) return;
    setBusy(true);
    try {
      await createTable();
      await dispatch({ type: 'begin', mode: m, rounds, fillBots: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Masa kurulamadı.');
    } finally { setBusy(false); }
  };

  const leave = async () => {
    if (!table) return;
    const host = table.hostId === userId;
    try {
      const humans = table.seats.filter((s) => s.type === 'human').length;
      if (table.phase === 'lobby' && host && humans === 1) await dissolve();
      else if (table.phase === 'finished' && humans === 1) await dissolve();
      else { if (mySeat >= 0) await dispatch({ type: 'leave' }); selectTable(null); }
    } catch { selectTable(null); }
  };

  const takeSeat = (seat: number) => act({ type: 'sit', seat });

  return (
    <div className={`op-layer bt-layer ${open ? '' : 'is-hidden'}`}>
      <header className="bt-head">
        <button type="button" className="bt-back" onClick={() => (table ? selectTable(null) : onClose())} aria-label="Geri">
          <ChevronLeft size={18} /> {table ? 'Masalar' : 'Mağaza'}
        </button>
        <h1>Batak <em>Kule</em></h1>
        <span className="bt-head-sub">Tekli · Eşli · İhaleli</span>
      </header>

      {!table ? (
        <div className="bt-home">
          <section className="bt-card">
            <h2>Hızlı oyun</h2>
            <p className="bt-lead">Boş koltuklara bot oturur. Masaya biri katılmak isterse bir botun yerine geçebilir.</p>
            <ModeCards mode={mode} onMode={setMode} />
            <RoundsPicker rounds={rounds} onRounds={setRounds} />
            <div className="bt-actions">
              <button type="button" className="ok-cta" disabled={busy} onClick={() => quick(mode)}>Botlarla başla</button>
              <button
                type="button"
                className="ok-cta ghost"
                disabled={busy}
                onClick={async () => { try { await createTable(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Masa kurulamadı.'); } }}
              >
                Arkadaşlarla masa kur
              </button>
            </div>
          </section>

          <section className="bt-card">
            <h2>Odadaki masalar</h2>
            {tables.length === 0 && <p className="bt-lead">Henüz masa yok. Bir masa kur, arkadaşların katılsın.</p>}
            <ul className="bt-list">
              {tables.map((t) => {
                const mine = seatOf(t.state, userId) >= 0;
                const host = t.state.seats.find((s) => s.userId === t.state.hostId);
                const open = t.state.seats.some((s) => s.type === 'open');
                const bots = t.state.seats.some((s) => s.type === 'bot');
                return (
                  <li key={t.id}>
                    <div>
                      <b>{host?.name ?? 'Masa'} masası</b>
                      <small>
                        {t.state.mode === 'team' ? 'Eşli' : 'Tekli'} · {t.state.phase === 'lobby' ? 'Oyuncu bekliyor' : t.state.phase === 'finished' ? 'Bitti' : `${t.state.round}. el`}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="ok-cta small"
                      onClick={async () => {
                        selectTable(t.id);
                        if (!mine && t.state.phase === 'lobby' && open) await act({ type: 'join' });
                      }}
                    >
                      {mine ? 'Devam et' : t.state.phase === 'lobby' && open ? 'Katıl' : bots ? 'Bak / Yerine geç' : 'İzle'}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      ) : table.phase === 'lobby' ? (
        <div className="bt-home single">
          <section className="bt-card">
            <h2>Masa</h2>
            <ModeCardsReadonly host={table.hostId === userId} mode={mode} onMode={setMode} />
            <ul className="bt-seats">
              {table.seats.map((s, i) => (
                <li key={i} className={s.type}>
                  <span className="ok-avatar">{s.type === 'open' ? '?' : s.name.slice(0, 1).toUpperCase()}</span>
                  <b>{s.type === 'open' ? 'Boş koltuk' : s.name}</b>
                  <em>Koltuk {i + 1}</em>
                  {mySeat < 0 && s.type === 'open' && <button type="button" className="ok-seat-sit" onClick={() => takeSeat(i)}>Otur</button>}
                  {s.userId === table.hostId && <i>Kuran</i>}
                </li>
              ))}
            </ul>
            <p className="bt-hint">Eşli modda karşılıklı koltuklar ortaktır: 1 ile 3, 2 ile 4.</p>
            {table.hostId === userId ? (
              <>
                <RoundsPicker rounds={rounds} onRounds={setRounds} />
                <div className="bt-actions">
                  <button type="button" className="ok-cta" onClick={() => act({ type: 'begin', mode, rounds, fillBots: true })}>
                    {table.seats.some((s) => s.type === 'open') ? 'Boşlara bot koy ve başla' : 'Oyunu başlat'}
                  </button>
                  <button type="button" className="ok-cta ghost" onClick={leave}>Masayı kapat</button>
                </div>
              </>
            ) : (
              <div className="bt-actions">
                <p className="bt-lead">Oyunu masayı kuran başlatır.</p>
                {mySeat < 0 && table.seats.some((s) => s.type === 'open') && <button type="button" className="ok-cta" onClick={() => act({ type: 'sit' })}>Masaya otur</button>}
                <button type="button" className="ok-cta ghost" onClick={leave}>Ayrıl</button>
              </div>
            )}
          </section>
        </div>
      ) : (
        <BatakTable state={table} userId={userId} now={now} onAction={act} onLeave={leave} onTakeSeat={takeSeat} />
      )}
    </div>
  );
}

function ModeCardsReadonly({ host, mode, onMode }: { host: boolean; mode: BatakMode; onMode: (m: BatakMode) => void }) {
  if (!host) return null;
  return <ModeCards mode={mode} onMode={onMode} />;
}
