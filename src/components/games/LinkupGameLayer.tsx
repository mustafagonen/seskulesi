'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { ArrowLeftRight, ChevronLeft, Flag, Link2, Route, type LucideIcon } from 'lucide-react';
import type { useLinkupGame } from '@/hooks/useLinkupGame';
import { MODE_NAMES } from '@/lib/games/linkup/meta';
import type { BotLevel, LinkupAction, LinkupMode, LinkupState } from '@/lib/games/linkup/types';
import { Bulbs, CasinoLoader, Dealer } from './cards/Casino';
import { ClearGames } from './ClearGames';
import { Crest } from './linkup/Crest';
import { LinkupTable, MODE_HELP } from './linkup/LinkupTable';
import { initials } from '@/lib/initials';

const MODES: LinkupMode[] = ['classic', 'career', 'country', 'reverse'];
const MODE_ICON: Record<LinkupMode, LucideIcon> = { classic: Link2, career: Route, country: Flag, reverse: ArrowLeftRight };
const LEVELS: BotLevel[] = [1, 2, 3];
const LEVEL_TEXT: Record<BotLevel, string> = { 1: 'Kolay', 2: 'Orta', 3: 'Zor' };
const LEVEL_HINT: Record<BotLevel, string> = { 1: 'Çok bilinen futbolcular, yavaş rakip.', 2: 'Karışık sorular, dengeli rakip.', 3: 'Az bilinen futbolcular, hızlı rakip.' };

function ModePick({ mode, onMode }: { mode: LinkupMode; onMode: (m: LinkupMode) => void }) {
  return (
    <div className="bk-modes lu-modes">
      {MODES.map((m) => {
        const Icon = MODE_ICON[m];
        return (
          <button key={m} type="button" className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => onMode(m)}>
            <span className="bk-mode-ico"><Icon size={22} strokeWidth={2.2} /></span>
            <b>{MODE_NAMES[m]}</b>
            <small>{MODE_HELP[m].text}</small>
          </button>
        );
      })}
    </div>
  );
}

function LevelPick({ level, onLevel }: { level: BotLevel; onLevel: (l: BotLevel) => void }) {
  return (
    <>
      <div className="bk-rounds words" role="radiogroup" aria-label="Seviye">
        <small>Seviye</small>
        <div>
          {LEVELS.map((l) => (
            <button key={l} type="button" role="radio" aria-checked={level === l} className={level === l ? 'on' : ''} onClick={() => onLevel(l)}>{LEVEL_TEXT[l]}</button>
          ))}
        </div>
      </div>
      <p className="bk-note">{LEVEL_HINT[level]}</p>
    </>
  );
}

function phaseText(s: LinkupState) {
  if (s.phase === 'lobby') return 'Rakip bekliyor';
  return `${MODE_NAMES[s.mode]} · ${s.phase === 'finished' ? 'maç bitti' : `${s.round}. tur`} · ${s.score[0]} – ${s.score[1]}`;
}

export function LinkupGameLayer({
  game,
  open,
  onLeave,
  onDissolve,
  canClear = false,
  onClear,
}: {
  game: ReturnType<typeof useLinkupGame>;
  open: boolean;
  onLeave: () => void;
  onDissolve: () => void;
  canClear?: boolean;
  onClear?: () => Promise<void>;
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.nickname || session?.user?.name || 'Oyuncu';
  const { matches, match, matchId, selectMatch, dispatch, createMatch, now } = game;
  const [mode, setMode] = useState<LinkupMode>('classic');
  const [level, setLevel] = useState<BotLevel>(2);
  const [busy, setBusy] = useState<string | null>(null);
  const runBusy = async (label: string, job: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(label);
    try { await job(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Maç yanıt vermedi.'); }
    finally { setBusy(null); }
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

  const act = useCallback(async (action: LinkupAction) => {
    try { await dispatch(action); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Maç güncellenemedi.'); }
  }, [dispatch]);

  const quick = () => runBusy('Maç kuruluyor', async () => {
    await createMatch();
    await dispatch({ type: 'begin', mode, vsBot: true, level });
  });
  const myMatch = matches.find((m) => m.state.phase !== 'finished' && m.state.seats.some((s) => s.type === 'human' && s.userId === userId));

  return (
    <div className={`op-layer bk-layer lu-layer ${open ? '' : 'is-hidden'}`}>
      {!match ? (
        <>
          <header className="bk-head">
            <h1>LinkUp <em>XI</em></h1>
            <span className="bk-head-sub">Futbol bilgi düellosu</span>
          </header>
          <div className="bk-home">
            <section className="bk-hero lu-hero">
              <Bulbs />
              <div className="bk-hero-dealer" aria-hidden>
                <Dealer game="linkup" sizes="340px" />
                <div className="cs-props lu-hero-crests"><Crest code="FB" size="lg" /><Crest code="RMA" size="lg" /></div>
              </div>
              <span className="bk-kicker">Futbol gecesi</span>
              <h2>Işıklar yandı, doğru ismi ilk sen yaz</h2>
              <p>İpucuna bak, futbolcuyu rakibinden önce bul. İlk 3 turu alan kupayı kaldırır.</p>
              <ModePick mode={mode} onMode={setMode} />
              <LevelPick level={level} onLevel={setLevel} />
              <div className="bk-actions">
                {myMatch ? (
                  <button type="button" className="bk-cta" onClick={() => selectMatch(myMatch.id)}>Maçıma dön</button>
                ) : (
                  <>
                    <button type="button" className="bk-cta" disabled={!!busy} onClick={quick}>Bilgisayara karşı oyna</button>
                    <button type="button" className="bk-cta ghost" disabled={!!busy} onClick={() => runBusy('Masa kuruluyor', createMatch)}>Arkadaşınla masa kur</button>
                  </>
                )}
              </div>
            </section>

            <section className="bk-list-card">
              <h2>Odadaki maçlar</h2>
              {matches.length === 0 && <p className="bk-empty">Henüz maç yok. İlk masayı sen kur, arkadaşın katılsın.</p>}
              <ul className="bk-list">
                {matches.map(({ id, state: s }) => {
                  const mine = s.seats.some((x) => x.type === 'human' && x.userId === userId);
                  const host = s.seats.find((x) => x.userId === s.hostId);
                  const joinable = s.phase === 'lobby' && s.seats.some((x) => x.type === 'open');
                  return (
                    <li key={id} className={mine ? 'mine' : ''}>
                      <div className="bk-list-info">
                        <b>{host?.name ?? 'Masa'} masası</b>
                        <small>{phaseText(s)}</small>
                        <div className="bk-list-seats">
                          {s.seats.map((x, i) => <span key={i} className={x.type} title={x.type === 'open' ? 'Boş koltuk' : x.name}>{x.type === 'open' ? '·' : initials(x.name)}</span>)}
                        </div>
                      </div>
                      <div className="bk-list-btns">
                        <button
                          type="button"
                          className="bk-cta small"
                          disabled={!!busy}
                          onClick={async () => {
                            selectMatch(id);
                            resume.current = false;
                            if (!mine && joinable) await act({ type: 'join', name: userName });
                          }}
                        >
                          {mine ? 'Devam et' : joinable ? 'Katıl' : 'İzle'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {canClear && onClear && <ClearGames disabled={!!busy} empty={matches.length === 0} onClear={() => void runBusy('Masalar dağıtılıyor', onClear)} />}
            </section>
          </div>
        </>
      ) : match.phase === 'lobby' ? (
        <Lobby
          s={match}
          userId={userId}
          mode={mode}
          level={level}
          onMode={setMode}
          onLevel={setLevel}
          onStart={(vsBot) => act({ type: 'begin', mode, vsBot, level })}
          onSit={() => act({ type: 'join', name: userName })}
          onBack={() => selectMatch(null)}
          onLeave={onLeave}
          onDissolve={onDissolve}
        />
      ) : (
        <LinkupTable
          key={matchId ?? ''}
          state={match}
          userId={userId}
          userName={userName}
          now={now}
          active={open}
          onAction={act}
          onBack={() => selectMatch(null)}
          onLeave={onLeave}
        />
      )}
      {busy && <CasinoLoader game="linkup" text={`${busy}…`} />}
    </div>
  );
}

function Lobby({ s, userId, mode, level, onMode, onLevel, onStart, onSit, onBack, onLeave, onDissolve }: {
  s: LinkupState; userId: string; mode: LinkupMode; level: BotLevel;
  onMode: (m: LinkupMode) => void; onLevel: (l: BotLevel) => void; onStart: (vsBot: boolean) => void; onSit: () => void; onBack: () => void; onLeave: () => void; onDissolve: () => void;
}) {
  const host = s.hostId === userId;
  const seated = s.seats.some((x) => x.type === 'human' && x.userId === userId);
  const empty = s.seats.some((x) => x.type === 'open');
  return (
    <>
      <header className="bk-top cs-lobby-top">
        <button type="button" className="bk-iconbtn" onClick={onBack} aria-label="Maçlara dön"><ChevronLeft size={18} /> <span>Maçlar</span></button>
        <div className="bk-top-mid"><span className="bk-pill">Maç hazırlanıyor</span></div>
      </header>
      <div className="bk-home solo">
        <section className="bk-hero lu-hero">
          <Bulbs />
          <div className="bk-hero-dealer" aria-hidden><Dealer game="linkup" sizes="340px" /></div>
          <span className="bk-kicker">LinkUp XI</span>
          <h2>{empty ? 'Rakip bekleniyor' : 'İki taraf da hazır'}</h2>
          <p>{!host ? 'Maçı masayı kuran başlatır.' : empty ? 'Arkadaşın katılınca maçı başlat. Beklemeden bilgisayara karşı da oynayabilirsin.' : 'Modu seç ve maçı başlat.'}</p>
          <ul className="cs-seats duel">
            {s.seats.map((x, i) => (
              <li key={i} className={x.type}>
                <i aria-hidden>{x.type === 'open' ? '+' : initials(x.name)}</i>
                <b>{x.type === 'open' ? 'Boş koltuk' : x.name}</b>
                <small>{x.type === 'open' ? 'Bekleniyor' : x.userId === s.hostId ? 'Masayı kuran' : x.userId === userId ? 'Sen' : 'Hazır'}</small>
              </li>
            ))}
          </ul>
          {host ? (
            <>
              <ModePick mode={mode} onMode={onMode} />
              {empty && <LevelPick level={level} onLevel={onLevel} />}
              <div className="bk-actions">
                <button type="button" className="bk-cta" onClick={() => onStart(empty)}>{empty ? 'Bilgisayara karşı başla' : 'Maçı başlat'}</button>
                <button type="button" className="bk-cta ghost" onClick={onDissolve}>Masayı dağıt</button>
              </div>
            </>
          ) : (
            <div className="bk-actions">
              {!seated && empty && <button type="button" className="bk-cta" onClick={onSit}>Masaya otur</button>}
              <button type="button" className="bk-cta ghost" onClick={onLeave}>{seated ? 'Masadan kalk' : 'Listeye dön'}</button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
