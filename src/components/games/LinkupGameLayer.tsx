'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { ChevronLeft } from 'lucide-react';
import { useLinkupGame } from '@/hooks/useLinkupGame';
import { MODE_NAMES } from '@/lib/games/linkup/engine';
import type { BotLevel, LinkupAction, LinkupMode } from '@/lib/games/linkup/types';
import { LinkupTable, MODE_HELP } from './linkup/LinkupTable';

const MODES: LinkupMode[] = ['classic', 'career', 'country', 'reverse'];
const LEVELS: BotLevel[] = [1, 2, 3];
const LEVEL_TEXT: Record<BotLevel, string> = { 1: 'Kolay', 2: 'Orta', 3: 'Zor' };
const LEVEL_HINT: Record<BotLevel, string> = { 1: 'Çok bilinen', 2: 'Karışık', 3: 'Az bilinen' };

function ModePicker({ mode, onMode }: { mode: LinkupMode; onMode: (m: LinkupMode) => void }) {
  return (
    <div className="lu-modes">
      {MODES.map((m) => (
        <button key={m} type="button" className={`lu-mode ${mode === m ? 'on' : ''}`} onClick={() => onMode(m)}>
          <b>{MODE_NAMES[m]}</b>
          <span>{MODE_HELP[m].text}</span>
        </button>
      ))}
    </div>
  );
}

function LevelPicker({ level, onLevel }: { level: BotLevel; onLevel: (l: BotLevel) => void }) {
  return (
    <div className="lu-levels" role="radiogroup" aria-label="Soru seviyesi">
      {LEVELS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={level === l} className={level === l ? 'on' : ''} onClick={() => onLevel(l)}>
          {LEVEL_TEXT[l]}
          <small>{LEVEL_HINT[l]}</small>
        </button>
      ))}
    </div>
  );
}

export function LinkupGameLayer({
  roomId,
  open,
  onClose,
  canClear = false,
  onClear,
}: {
  roomId: string;
  open: boolean;
  onClose: () => void;
  canClear?: boolean;
  onClear?: () => Promise<void>;
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.nickname || session?.user?.name || 'Oyuncu';
  const { matches, match, selectMatch, dispatch, createMatch, dissolve, tick, now } = useLinkupGame(roomId);
  const [mode, setMode] = useState<LinkupMode>('classic');
  const [level, setLevel] = useState<BotLevel>(2);
  const [busy, setBusy] = useState(false);
  const [wash, setWash] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const runWash = async (label: string, job: () => Promise<void>) => {
    if (wash) return;
    setWash(label);
    try { await job(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Maç yanıt vermedi.'); }
    finally { setWash(null); }
  };
  const resume = useRef(true);

  useEffect(() => {
    if (!open) { resume.current = true; return; }
    if (!resume.current || !userId) return;
    const mine = matches.find((m) => m.state.seats.some((s) => s.type === 'human' && s.userId === userId));
    if (!mine) return;
    selectMatch(mine.id);
    resume.current = false;
  }, [open, matches, selectMatch, userId]);

  const mySeat = match ? match.seats.findIndex((s) => s.type === 'human' && s.userId === userId) : -1;
  const live = match && (match.phase === 'playing' || match.phase === 'roundEnd');
  const version = match?.version ?? 0;
  useEffect(() => {
    if (!live || !match || mySeat < 0) return;
    let stopped = false;
    let timer = 0;
    const schedule = (delay: number) => {
      timer = window.setTimeout(async () => {
        if (stopped) return;
        try {
          const moved = await tick();
          if (!moved && !stopped) schedule(700);
        } catch {
          if (!stopped) schedule(2500);
        }
      }, delay);
    };
    const q = match.q;
    const targets = [
      match.phase === 'roundEnd' ? match.nextAt : match.deadline,
      match.phase === 'playing' && match.plan ? match.plan.at : Infinity,
      match.phase === 'playing' && q?.kind === 'career' && q.shown < q.path.length ? q.nextAt : Infinity,
    ];
    const at = Math.min(...targets);
    schedule(Math.max(0, at - now()) + 120 + mySeat * 220);
    return () => { stopped = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, mySeat, version, tick, now]);

  const act = useCallback(async (action: LinkupAction) => {
    try { await dispatch(action); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Maç güncellenemedi.'); }
  }, [dispatch]);

  const quickBot = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await createMatch();
      await dispatch({ type: 'begin', mode, vsBot: true, level });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Maç kurulamadı.');
    } finally { setBusy(false); }
  };

  const leaveMatch = async () => {
    if (!match) return;
    const host = match.hostId === userId;
    try {
      if (match.phase === 'lobby' && host && match.seats.filter((s) => s.type === 'human').length === 1) await dissolve();
      else {
        if (mySeat >= 0) await dispatch({ type: 'leave', userId });
        selectMatch(null);
      }
    } catch { selectMatch(null); }
  };

  return (
    <div className={`lu-layer ${open ? '' : 'is-hidden'}`}>
      {wash && (
        <div className="ok-busy" role="status">
          <div className="ok-busy-card">
            <span className="ok-busy-tiles" aria-hidden><i /><i /><i /></span>
            <b>{wash}</b>
          </div>
        </div>
      )}
      <header className="lu-head">
        <button type="button" className="lu-back" onClick={() => (match ? selectMatch(null) : onClose())} aria-label="Geri">
          <ChevronLeft size={18} /> {match ? 'Maçlar' : 'Mağaza'}
        </button>
        <h1>LinkUp <em>XI</em></h1>
        <span className="lu-head-sub">Futbol bilgi düellosu</span>
      </header>

      {!match ? (
        <div className="lu-home">
          <section className="lu-card">
            <h2>Hızlı maç</h2>
            <p className="lu-lead">İki kulübü ya da ipucunu gör, doğru futbolcuyu rakibinden önce yaz. İlk 3 turu alan kazanır.</p>
            <ModePicker mode={mode} onMode={setMode} />
            <div className="lu-row">
              <LevelPicker level={level} onLevel={setLevel} />
            </div>
            <div className="lu-actions left">
              <button type="button" className="lu-cta" disabled={busy || !!wash} onClick={() => runWash('Maç kuruluyor', quickBot)}>Bilgisayara karşı oyna</button>
              <button
                type="button"
                className="lu-cta ghost"
                disabled={busy}
                onClick={() => runWash('Masa kuruluyor', () => createMatch().then(() => {}))}
              >
                Arkadaşınla oyna (masa kur)
              </button>
            </div>
          </section>

          <section className="lu-card">
            <h2>Odadaki maçlar</h2>
            {matches.length === 0 && <p className="lu-empty">Henüz maç yok. Bir masa kur, arkadaşın katılsın.</p>}
            <ul className="lu-list">
              {matches.map((m) => {
                const mine = m.state.seats.some((s) => s.type === 'human' && s.userId === userId);
                const host = m.state.seats.find((s) => s.userId === m.state.hostId);
                const full = m.state.seats.every((s) => s.type !== 'open');
                return (
                  <li key={m.id}>
                    <div>
                      <b>{host?.name ?? 'Masa'} masası</b>
                      <small>
                        {m.state.phase === 'lobby' ? 'Rakip bekliyor' : `${m.state.score[0]} – ${m.state.score[1]} · ${MODE_NAMES[m.state.mode]}`}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="lu-cta small"
                      onClick={async () => {
                        selectMatch(m.id);
                        if (!mine && m.state.phase === 'lobby' && !full) await act({ type: 'join', name: userName });
                      }}
                    >
                      {mine ? 'Devam et' : m.state.phase === 'lobby' && !full ? 'Katıl' : 'İzle'}
                    </button>
                  </li>
                );
              })}
            </ul>
            {canClear && (
              <div className="lu-actions left">
                <button
                  type="button"
                  className="lu-cta ghost"
                  disabled={!!wash || matches.length === 0}
                  title={matches.length === 0 ? 'Kapatılacak masa yok' : 'Açık masaları kapat'}
                  onClick={() => setConfirmClear(true)}
                >
                  Açık oyunları kapat
                </button>
              </div>
            )}
          </section>
        </div>
      ) : match.phase === 'lobby' ? (
        <div className="lu-home">
          <section className="lu-card">
            <h2>Maç masası</h2>
            <ul className="lu-seats">
              {match.seats.map((s, i) => (
                <li key={i} className={s.type}>
                  <span className="lu-avatar">{s.type === 'open' ? '?' : s.name.slice(0, 1).toUpperCase()}</span>
                  <b>{s.type === 'open' ? 'Rakip bekleniyor…' : s.name}</b>
                  {s.userId === match.hostId && <em>Kuran</em>}
                </li>
              ))}
            </ul>
            {match.hostId === userId ? (
              <>
                <ModePicker mode={mode} onMode={setMode} />
                {match.seats[1].type === 'open' && <LevelPicker level={level} onLevel={setLevel} />}
                <div className="lu-actions left">
                  {match.seats[1].type === 'open' ? (
                    <button type="button" className="lu-cta" onClick={() => act({ type: 'begin', mode, vsBot: true, level })}>
                      Bilgisayara karşı başla
                    </button>
                  ) : (
                    <button type="button" className="lu-cta" onClick={() => act({ type: 'begin', mode, vsBot: false, level })}>Maçı başlat</button>
                  )}
                  <button type="button" className="lu-cta ghost" onClick={leaveMatch}>Masayı kapat</button>
                </div>
                {match.seats[1].type === 'open' && <p className="lu-hint">Arkadaşın katılırsa “Maçı başlat” görünür; beklemeden bilgisayara karşı da oynayabilirsin.</p>}
              </>
            ) : (
              <>
                <p className="lu-hint">Maçı kuran başlatınca oyun açılır. Mod: {MODE_NAMES[mode]}</p>
                <div className="lu-actions left">
                  {mySeat < 0 && match.seats.some((s) => s.type === 'open') && (
                    <button type="button" className="lu-cta" onClick={() => act({ type: 'join', name: userName })}>Masaya otur</button>
                  )}
                  <button type="button" className="lu-cta ghost" onClick={leaveMatch}>Ayrıl</button>
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <LinkupTable state={match} userId={userId} userName={userName} now={now} onAction={act} onLeave={leaveMatch} />
      )}
      {confirmClear && (
        <div className="ok-overlay" role="dialog" aria-modal onClick={() => { if (!wash) setConfirmClear(false); }}>
          <div className="ok-modal small" onClick={(e) => e.stopPropagation()}>
            <span className="ok-modal-kicker">Masalar</span>
            <h2>Açık oyunları kapat</h2>
            <p>Bu odadaki bütün 101, LinkUp, Blackjack ve Batak masaları silinir. Devam edilsin mi?</p>
            <div className="ok-modal-actions">
              <button type="button" className="ok-cta ghost" disabled={!!wash} onClick={() => setConfirmClear(false)}>Vazgeç</button>
              <button
                type="button"
                className="ok-cta danger"
                disabled={!!wash}
                onClick={() => {
                  setConfirmClear(false);
                  runWash('Masalar dağıtılıyor', () => onClear?.() ?? Promise.resolve());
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
