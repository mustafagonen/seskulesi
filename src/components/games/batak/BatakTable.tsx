'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, History, ListOrdered } from 'lucide-react';
import { BatakScene, type Anchor } from './three/scene';
import { layoutVars, tableLayout, type TableLayout } from '@/components/games/cards/layout';
import { CardFace } from '@/components/games/cards/CardArt';
import { Bulbs, CoinRain, StageDealer } from '@/components/games/cards/Casino';
import { sfx, unlockAudio } from '@/components/games/blackjack/sound';
import { SoundButtons } from '@/components/games/cards/SoundButtons';
import {
  AUTO_MS, BID_MS, canPass, controllerOf, dummyOf, handOpen, legalCards, minBidFor, moverOf, partnerOf, playRuleHint, seatOf,
  SUIT_NAME, SUIT_SYMBOL, suitOf, teamOf, TURN_MS,
} from '@/lib/games/batak/engine';
import { botTrump, estimate, teamEstimate } from '@/lib/games/batak/bot';
import type { BatakAction, BatakSeat, BatakState, Suit } from '@/lib/games/batak/types';
import { initials } from '@/lib/initials';

type Act = (a: Partial<BatakAction> & { type: string }) => Promise<boolean>;
const RED = (s: number) => s === 1 || s === 2;
const RESULT_DELAY_MS = 1300;

function useNow(now: () => number, every = 250) {
  const [t, setT] = useState(() => now());
  useEffect(() => {
    const id = window.setInterval(() => setT(now()), every);
    return () => window.clearInterval(id);
  }, [now, every]);
  return t;
}

export function Suit({ s, className = '' }: { s: number; className?: string }) {
  return <span className={`bk-suit ${RED(s) ? 'red' : 'blk'} ${className}`}>{SUIT_SYMBOL[s]}</span>;
}

const RANK_LABELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
function MiniCard({ c }: { c: number }) {
  return <CardFace className="bk-mini" label={RANK_LABELS[c % 13]} suit={suitOf(c)} />;
}

function actorOf(s: BatakState) {
  if (s.phase === 'bidding') return s.bidTurn;
  if (s.phase === 'trump') return s.contract?.seat ?? -1;
  if (s.phase === 'playing') return s.turn;
  return -1;
}
const nameOf = (s: BatakState, seat: number) => s.seats[seat]?.name.replace(/\s*\(Bot\)$/, '') ?? '';
function limitFor(s: BatakState, seat: number) {
  const x = s.seats[seat];
  if (x?.auto) return AUTO_MS;
  return s.phase === 'playing' ? TURN_MS : BID_MS;
}

/* ───────── oyuncu kartı ───────── */

function Plate({ s, seat, rel, at, t, me, canSit, onSit }: {
  s: BatakState; seat: number; rel: number; at?: Anchor; t: number; me: boolean; canSit: boolean; onSit: () => void;
}) {
  const x: BatakSeat = s.seats[seat];
  const acting = actorOf(s) === seat;
  // Açık elin süresi, o eli oynayan ihalecinin süresidir.
  const mover = controllerOf(s, seat);
  const timed = acting && s.seats[mover].type === 'human';
  const total = timed ? limitFor(s, mover) : 0;
  const left = timed && s.deadline ? Math.max(0, s.deadline - t) : 0;
  const pct = total ? Math.min(1, left / total) : acting ? 1 : 0;
  const bid = s.bids[seat];
  const contract = s.contract;
  const bidder = contract?.seat === seat;
  const team = s.mode === 'team';
  const showTricks = s.phase === 'playing' || s.phase === 'trickEnd' || s.phase === 'handEnd';
  const style = rel === 0 || !at ? undefined : { left: at.x, top: at.y };
  const open = x.type === 'open';
  const shownHand = dummyOf(s) === seat && (s.phase === 'playing' || s.phase === 'trickEnd');
  return (
    <div
      className={`bk-plate r${rel} ${acting ? 'is-acting' : ''} ${bidder ? 'is-bidder' : ''} ${me ? 'is-me' : ''} ${team ? `team${teamOf(seat)}` : ''} ${open ? 'is-open' : ''}`}
      style={style}
    >
      <div className="bk-ava" style={{ ['--p' as string]: pct }}>
        <span>{open ? '?' : initials(x.name)}</span>
        {s.dealer === seat && s.phase !== 'lobby' && <i className="bk-dealer" title="Dağıtan">D</i>}
      </div>
      <div className="bk-plate-body">
        <b>{open ? 'Boş koltuk' : x.name.replace(/\s*\(Bot\)$/, '')}</b>
        <div className="bk-plate-tags">
          {shownHand ? <em className="shown">AÇIK</em> : x.type === 'bot' && <em className="bot">BOT</em>}
          {x.auto && <em className="auto">OTO</em>}
          {team && !open && <em className={`tm tm${teamOf(seat)}`}>{teamOf(seat) === 0 ? 'A' : 'B'}</em>}
          {s.phase !== 'lobby' && <em className="score">{s.score[seat]}</em>}
          {showTricks && <em className="tricks">{s.tricksWon[seat]}{bidder ? `/${contract?.bid}` : ''} el</em>}
          {acting && total > 0 && <em className="clock">{Math.ceil(left / 1000)}</em>}
        </div>
      </div>
      {s.phase === 'bidding' && bid !== null && (
        <span className={`bk-bubble ${bid === 0 ? 'pass' : s.high?.seat === seat ? 'high' : ''}`}>{bid === 0 ? 'Pas' : bid}</span>
      )}
      {bidder && contract?.trump !== null && contract?.trump !== undefined && (
        <span className="bk-bubble contract"><Suit s={contract.trump} /> {contract.bid}</span>
      )}
      {canSit && <button type="button" className="bk-sit" onClick={onSit}>{open ? 'Otur' : 'Yerine otur'}</button>}
    </div>
  );
}

/* ───────── paneller ───────── */

function BidPanel({ s, my, t, onBid }: { s: BatakState; my: number; t: number; onBid: (n: number) => void }) {
  const min = minBidFor(s);
  const hand = s.hands[my];
  const best = botTrump(hand);
  const est = Math.round(s.mode === 'team' ? teamEstimate(hand, best) : estimate(hand, best));
  // El en düşük ihaleye yetmiyorsa ve pas geçilebiliyorsa sayı önerilmez.
  const advice = est < min && canPass(s) ? -1 : Math.max(min, Math.min(13, est));
  const left = Math.max(0, s.deadline - t);
  const amounts = Array.from({ length: 14 - min }, (_, i) => min + i);
  return (
    <div className="bk-panel bk-bid">
      <header>
        <h3>İhale sırası sende</h3>
        <span className="bk-count">{Math.ceil(left / 1000)}</span>
      </header>
      <p className="bk-panel-sub">
        {s.high ? <>En yüksek: <b>{s.seats[s.high.seat].name.replace(/\s*\(Bot\)$/, '')} · {s.high.bid}</b></> : canPass(s) ? 'Henüz ihale yok.' : 'Herkes pas geçti: dağıtan olarak ihaleyi sen alırsın.'}
        <span className="bk-est">{s.mode === 'team' ? 'Ortağınla' : 'Elin'} yaklaşık <b>{est}</b> el {s.mode === 'team' ? 'alırsınız' : 'alır'} (<Suit s={best} /> koz)</span>
      </p>
      <div className="bk-bid-grid">
        {amounts.map((n) => (
          <button key={n} type="button" className={n === advice ? 'hint' : ''} onClick={() => onBid(n)}>{n}</button>
        ))}
        <button type="button" className="pass" style={{ '--rest': 7 - (amounts.length % 7) } as CSSProperties} disabled={!canPass(s)} onClick={() => onBid(0)}>Pas</button>
      </div>
    </div>
  );
}

function TrumpPanel({ s, my, t, onTrump }: { s: BatakState; my: number; t: number; onTrump: (x: Suit) => void }) {
  const hand = s.hands[my];
  const best = botTrump(hand);
  const left = Math.max(0, s.deadline - t);
  return (
    <div className="bk-panel bk-trump">
      <header>
        <h3>Kozu seç</h3>
        <span className="bk-count">{Math.ceil(left / 1000)}</span>
      </header>
      <p className="bk-panel-sub"><span><b>{s.contract?.bid}</b> el almalısın, ilk kartı sen atarsın.{s.mode === 'team' && <> {nameOf(s, partnerOf(my))} elini açacak, onu da sen oynarsın.</>}</span></p>
      <div className="bk-trump-grid">
        {([0, 1, 2, 3] as Suit[]).map((x) => {
          const n = hand.filter((c) => suitOf(c) === x).length;
          return (
            <button key={x} type="button" className={`${RED(x) ? 'red' : 'blk'} ${x === best ? 'hint' : ''}`} onClick={() => onTrump(x)}>
              <span className="sym">{SUIT_SYMBOL[x]}</span>
              <b>{SUIT_NAME[x]}</b>
              <small>{n} kart · ~{Math.round(estimate(hand, x))} el</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface Banner { id: number; title: ReactNode; sub?: ReactNode; big?: boolean; tone?: 'gold' | 'red' | 'green' }

/* ───────── masa ───────── */

export function BatakTable({ state, userId, now, active, onAction, onBack, onLeave, onTakeSeat, lobby }: {
  state: BatakState;
  userId: string;
  now: () => number;
  active: boolean;
  onAction: Act;
  onBack: () => void;
  onLeave: () => void;
  onTakeSeat: (seat: number) => void;
  lobby?: ReactNode;
}) {
  const t = useNow(now);
  const myReal = seatOf(state, userId);
  const seated = myReal >= 0;
  const my = seated ? myReal : 0;
  // Oyun saat yönünün tersine döner: benden sonraki oyuncu sağımda oturur.
  const rel = useCallback((seat: number) => (my - seat + 4) % 4, [my]);
  const team = state.mode === 'team';

  /* İyimser kart: tıkladığım kart sunucu cevabını beklemeden yere gider. */
  const [optimistic, setOptimistic] = useState<{ card: number; version: number } | null>(null);
  const shown = useMemo<BatakState>(() => {
    if (!optimistic || optimistic.version !== state.version || state.phase !== 'playing') return state;
    const from = state.turn;
    if (!state.hands[from]?.includes(optimistic.card)) return state;
    return {
      ...state,
      hands: state.hands.map((h, i) => (i === from ? h.filter((c) => c !== optimistic.card) : h)),
      trick: [...state.trick, { seat: from, card: optimistic.card }],
      turn: -1,
    };
  }, [state, optimistic]);

  const hand = state.hands[my] ?? [];
  // Elim biterken (son kart yerdeyken) boş el "yüklenmedi" sayılmaz.
  const open = seated && (hand.length === 0 || handOpen(hand));
  /* Eşli oyunda ihaleyi alan, ortağının masaya açılan elini de oynar: sıra ondaysa hamle yine bendedir. */
  const dummy = dummyOf(state);
  const playing = state.phase === 'playing' && state.turn >= 0;
  const playSeat = playing && seated && controllerOf(state, state.turn) === my ? state.turn : my;
  const myTurn = playing && seated && controllerOf(state, state.turn) === my && handOpen(state.hands[state.turn]) && shown === state;
  const forPartner = myTurn && playSeat !== my;
  const legal = useMemo(() => (myTurn ? new Set(legalCards(state, playSeat)) : new Set<number>()), [state, myTurn, playSeat]);

  /* three.js sahnesi */
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BatakScene | null>(null);
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const [corner, setCorner] = useState<Anchor | null>(null);
  const [ui, setUi] = useState<TableLayout | null>(null);
  const [hint, setHint] = useState('');
  const pickRef = useRef<(c: number) => void>(() => {});
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let sc: BatakScene;
    try {
      sc = new BatakScene(host, { onPick: (c) => pickRef.current(c), onLayout: (a, c) => { setAnchors(a); setCorner(c); } });
    } catch {
      const f = requestAnimationFrame(() => setHint('Tarayıcın 3B çizimi desteklemiyor.'));
      return () => cancelAnimationFrame(f);
    }
    sceneRef.current = sc;
    const ro = new ResizeObserver(() => { setUi(tableLayout('batak', Math.max(1, host.clientWidth), Math.max(1, host.clientHeight))); sc.resize(); });
    ro.observe(host);
    return () => { ro.disconnect(); sc.dispose(); sceneRef.current = null; };
  }, []);
  useEffect(() => { sceneRef.current?.setActive(active); }, [active]);
  useEffect(() => {
    sceneRef.current?.update({ state: shown, my, open, legal, myTurn, dummy, playSeat });
  }, [shown, my, open, legal, myTurn, dummy, playSeat]);

  const play = useCallback(async (card: number) => {
    if (!myTurn) {
      if (seated && state.phase === 'playing') setHint(my === dummy ? `Elin açık; kartlarını ${nameOf(state, controllerOf(state, my))} oynuyor.` : 'Sıra sende değil.');
      return;
    }
    if (!state.hands[playSeat].includes(card)) { setHint(`Sıra ortağında: ${nameOf(state, playSeat)} adına onun açık elinden bir kart seç.`); return; }
    if (!legal.has(card)) { setHint(playRuleHint(state, playSeat)); return; }
    setHint('');
    setOptimistic({ card, version: state.version });
    sfx.card();
    const ok = await onAction({ type: 'play', card });
    if (!ok) setOptimistic(null);
  }, [myTurn, legal, seated, state, my, dummy, playSeat, onAction]);
  useEffect(() => { pickRef.current = play; }, [play]);
  useEffect(() => { if (!hint) return; const id = window.setTimeout(() => setHint(''), 2600); return () => window.clearTimeout(id); }, [hint]);

  /* Ses ve duyurular: durum farkından üretilir. */
  // Masa yalnızca istemcide çizilir (durum Firestore'dan gelir), bu yüzden doğrudan okunabilir.
  const [banner, setBanner] = useState<Banner | null>(null);
  const bannerId = useRef(0);
  const say = useCallback((b: Omit<Banner, 'id'>) => setBanner({ ...b, id: ++bannerId.current }), []);
  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(() => setBanner(null), banner.big ? 2300 : 1600);
    return () => window.clearTimeout(id);
  }, [banner]);

  const prev = useRef<BatakState | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (!p || p.dealId === 0 && state.dealId === 0) return;
    const name = (i: number) => state.seats[i]?.name.replace(/\s*\(Bot\)$/, '') ?? '';
    if (state.dealId !== p.dealId && state.phase === 'bidding') {
      say({ title: `${state.round}. El`, sub: `${state.totalRounds} elden · Dağıtan ${name(state.dealer)}`, big: true });
      sfx.shuffle();
      for (let i = 0; i < 13; i++) sfx.card(0.3 + i * 0.13);
      return;
    }
    if (p.phase === 'bidding' && state.phase === 'trump' && state.contract) {
      say({ title: <>İhale: {name(state.contract.seat)}</>, sub: `${state.contract.bid} el`, tone: 'gold' });
      sfx.chips();
    }
    if (p.phase === 'trump' && state.phase === 'playing' && state.contract?.trump != null) {
      const tr = state.contract.trump;
      const shownSeat = dummyOf(state);
      const goal = `${name(state.contract.seat)} ${state.contract.bid} el almalı`;
      say({ title: <>Koz <Suit s={tr} /> {SUIT_NAME[tr]}</>, sub: shownSeat >= 0 ? `${goal} · ${name(shownSeat)} elini açtı` : goal, big: true, tone: 'gold' });
      if (shownSeat >= 0) for (let i = 0; i < 13; i++) sfx.card(0.15 + i * 0.055); else sfx.flip();
    }
    if (state.played.length > p.played.length && !(optimistic && state.played[state.played.length - 1] === optimistic.card)) sfx.card();
    if ((state.history?.length ?? 0) > (p.history?.length ?? 0)) {
      const w = state.history[state.history.length - 1].winner;
      if (state.phase !== 'handEnd') say({ title: w === my && seated ? 'Eli aldın' : `${name(w)} aldı`, tone: w === my && seated ? 'green' : undefined });
      sfx.card(0); sfx.card(0.08); sfx.card(0.16);
    }
    if (!team && !p.broken && state.broken && state.phase === 'playing') say({ title: 'Koz kırıldı!', sub: 'Artık kozla el açılabilir', tone: 'red' });
    if (p.phase !== 'handEnd' && state.phase === 'handEnd') {
      const log = state.log[state.log.length - 1];
      const mine = seated && (log.bidder === my || (team && log.bidder === partnerOf(my)));
      if (log.made) { if (mine) sfx.win(); else sfx.chips(); } else if (mine) sfx.lose(); else sfx.chips();
    }
    if (p.phase !== 'finished' && state.phase === 'finished') {
      if (seated && state.winners.includes(my)) sfx.blackjack(); else sfx.lose();
    }
    if (seated && moverOf(state) === my && (moverOf(p) !== my || actorOf(state) !== actorOf(p))) sfx.turn();
    state.seats.forEach((x, i) => {
      const was = p.seats[i];
      if (x.type === 'human' && was && (was.type !== 'human' || was.userId !== x.userId) && state.phase !== 'lobby') {
        say({ title: `${name(i)} masaya oturdu`, tone: 'green' });
      }
    });
  }, [state, my, seated, team, say, optimistic]);

  // Süre azalınca tik sesi
  const secLeft = seated && moverOf(state) === my && state.deadline ? Math.ceil((state.deadline - t) / 1000) : 99;
  useEffect(() => { if (secLeft <= 5 && secLeft > 0) sfx.tick(); }, [secLeft]);

  /* El sonu sonucu biraz gecikmeyle açılır: kartlar desteye otursun. */
  const [resultFor, setResultFor] = useState(-1);
  useEffect(() => {
    if (state.phase !== 'handEnd') return;
    const id = window.setTimeout(() => setResultFor(state.dealId), RESULT_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [state.phase, state.dealId]);

  const [panel, setPanel] = useState<'none' | 'last' | 'score'>('none');
  const canSitHere = !seated;
  const sitTarget = (seat: number) => canSitHere && (state.phase === 'lobby' ? state.seats[seat].type === 'open' : state.seats[seat].type === 'bot');

  const contract = state.contract;
  const sideTricks = contract ? (team ? state.tricksWon[contract.seat] + state.tricksWon[partnerOf(contract.seat)] : state.tricksWon[contract.seat]) : 0;
  const lastLog = state.log[state.log.length - 1];
  const nextIn = Math.max(0, Math.ceil((state.nextAt - t) / 1000));
  // Eşli oyunda ortaklar aynı puanı yazar.
  const teamScore = (k: number) => state.score[k];

  const iWon = seated && (state.phase === 'finished' ? state.winners.includes(my)
    : state.phase === 'handEnd' && resultFor === state.dealId && !!lastLog?.made && (lastLog.bidder === my || (team && lastLog.bidder === partnerOf(my))));
  /* Kurpiyerin sözü: aşama değişince kısa bir baloncukta görünür. */
  const line = state.phase === 'lobby' ? 'Masamıza hoş geldiniz.'
    : state.phase === 'bidding' ? (state.high ? `En yüksek ihale ${state.high.bid}.` : 'İhaleler lütfen.')
      : state.phase === 'trump' ? 'Koz bekleniyor.'
        : state.phase === 'handEnd' ? (lastLog?.made ? 'İhale tuttu, tebrikler!' : 'İhale battı.')
          : state.phase === 'finished' ? `Kazanan: ${state.winners.map((i) => nameOf(state, i)).join(' ve ')}`
            : state.trickNo === 0 && dummy >= 0 ? `${nameOf(state, dummy)} elini açıyor.` : state.trickNo === 0 ? 'Bol şans!' : '';

  return (
    <div className={`bk-table ${state.phase === 'lobby' ? 'is-lobby' : ''} ${ui?.stack ? 'is-stack' : ''}`} style={layoutVars(ui) as CSSProperties} onPointerDown={() => unlockAudio()}>
      <StageDealer game="batak" at={corner} top={ui?.stack ? 54 : 10} width={ui?.w ?? 0} flip={ui?.stack} line={line} />
      <div ref={hostRef} className="bk-stage" />

      {/* Üst şerit */}
      <header className="bk-top">
        <button type="button" className="bk-iconbtn" onClick={onBack} aria-label="Masalara dön"><ChevronLeft size={18} /> <span>Masalar</span></button>
        <div className="bk-top-mid">
          {state.phase === 'lobby' ? (
            <span className="bk-pill">Masa hazırlanıyor</span>
          ) : contract ? (
            <span className="bk-pill contract">
              <b>{state.seats[contract.seat].name.replace(/\s*\(Bot\)$/, '')}</b>
              <i>{contract.bid}</i>
              {contract.trump !== null ? <Suit s={contract.trump} /> : <span className="bk-wait">koz seçiyor</span>}
              {contract.trump !== null && <small className={sideTricks >= contract.bid ? 'ok' : ''}>{sideTricks}/{contract.bid}</small>}
            </span>
          ) : state.phase === 'bidding' ? (
            <span className="bk-pill">İhale · {state.high ? <>en yüksek <b>{state.high.bid}</b></> : 'açılıyor'}</span>
          ) : null}
          {state.phase !== 'lobby' && <span className="bk-pill dim">{state.round}/{state.totalRounds}. el · {team ? 'Eşli' : 'Tekli'}</span>}
          {team && state.phase !== 'lobby' && (
            <span className="bk-pill dim">A {teamScore(0)} · B {teamScore(1)}</span>
          )}
        </div>
        <div className="bk-top-right">
          {state.lastTrick && state.phase !== 'lobby' && (
            <button type="button" className={`bk-iconbtn ${panel === 'last' ? 'on' : ''}`} onClick={() => setPanel(panel === 'last' ? 'none' : 'last')} aria-label="Son el"><History size={16} /><span>Son el</span></button>
          )}
          {state.phase !== 'lobby' && (
            <button type="button" className={`bk-iconbtn ${panel === 'score' ? 'on' : ''}`} onClick={() => setPanel(panel === 'score' ? 'none' : 'score')} aria-label="Puan tablosu"><ListOrdered size={16} /><span>Puanlar</span></button>
          )}
          <SoundButtons active={active} className="bk-iconbtn" />
        </div>
      </header>

      {/* Oyuncular */}
      {[0, 1, 2, 3].map((seat) => {
        const r = rel(seat);
        if (r === 0 && !seated && state.phase !== 'lobby' && state.seats[seat].type !== 'bot') return null;
        return (
          <Plate
            key={seat}
            s={state} seat={seat} rel={r} at={anchors[r]} t={t} me={seated && seat === my}
            canSit={sitTarget(seat)} onSit={() => onTakeSeat(seat)}
          />
        );
      })}

      {banner && (
        <div key={banner.id} className={`bk-banner ${banner.big ? 'big' : ''} ${banner.tone ?? ''}`}>
          <b>{banner.title}</b>
          {banner.sub && <small>{banner.sub}</small>}
        </div>
      )}

      {/* Alt bilgi şeridi */}
      {seated && state.phase === 'playing' && (
        <div className={`bk-turnbar ${myTurn ? 'mine' : ''}`}>
          {forPartner ? <>{nameOf(state, playSeat)} adına oyna<span className="more">: açık elinden kart seç</span> <em>{secLeft < 99 ? secLeft : ''}</em></>
            : myTurn ? <>Sıra sende, bir kart oyna <em>{secLeft < 99 ? secLeft : ''}</em></>
              : my === dummy && controllerOf(state, my) !== my ? <>Elin açık · kartlarını {nameOf(state, controllerOf(state, my))} oynuyor</>
                : <>Sıra: {nameOf(state, state.turn)}</>}
        </div>
      )}
      {hint && <div className="bk-hint">{hint}</div>}

      {seated && state.seats[my].auto && state.phase !== 'finished' && (
        <div className="bk-auto">
          <span>Süren doldu, yerine otomatik oynanıyor.</span>
          <button type="button" onClick={() => onAction({ type: 'resume' })}>Oyuna dön</button>
        </div>
      )}

      {seated && state.phase === 'bidding' && state.bidTurn === my && open && (
        <BidPanel s={state} my={my} t={t} onBid={(n) => { sfx.chip(); void onAction({ type: 'bid', amount: n }); }} />
      )}
      {seated && state.phase === 'trump' && contract?.seat === my && open && (
        <TrumpPanel s={state} my={my} t={t} onTrump={(x) => void onAction({ type: 'trump', suit: x })} />
      )}
      {seated && (state.phase === 'bidding' && state.bidTurn !== my || state.phase === 'trump' && contract?.seat !== my) && (
        <div className="bk-turnbar">
          {state.phase === 'bidding' ? <>İhale sırası: {nameOf(state, state.bidTurn)}</> : <>{state.seats[contract!.seat].name.replace(/\s*\(Bot\)$/, '')} kozu seçiyor</>}
        </div>
      )}
      {seated && !open && state.phase !== 'lobby' && state.phase !== 'finished' && state.phase !== 'handEnd' && (
        <div className="bk-turnbar">Kartların geliyor…</div>
      )}

      {/* İzleyici */}
      {!seated && state.phase !== 'lobby' && (
        <div className="bk-watch">
          <b>İzliyorsun</b>
          {state.seats.some((x) => x.type === 'bot') ? (
            <>
              <span>Bir botun yerine geçip kaldığı yerden oynayabilirsin:</span>
              <div className="bk-watch-btns">
                {state.seats.map((x, i) => x.type === 'bot' && (
                  <button key={i} type="button" onClick={() => onTakeSeat(i)}>{x.name.replace(/\s*\(Bot\)$/, '')} yerine otur</button>
                ))}
              </div>
            </>
          ) : <span>Masa dolu. Bir koltuk boşalınca oturabilirsin.</span>}
        </div>
      )}

      {/* Son el */}
      {panel === 'last' && state.lastTrick && (
        <div className="bk-pop" onClick={() => setPanel('none')}>
          <h4>Son el · {state.seats[state.lastTrick.winner].name.replace(/\s*\(Bot\)$/, '')} aldı</h4>
          <div className="bk-pop-cards">
            {state.lastTrick.cards.map((x) => (
              <figure key={x.card} className={x.seat === state.lastTrick!.winner ? 'win' : ''}>
                <MiniCard c={x.card} />
                <figcaption>{state.seats[x.seat].name.replace(/\s*\(Bot\)$/, '')}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}

      {/* Puan tablosu */}
      {panel === 'score' && (
        <div className="bk-modal-wrap" onClick={() => setPanel('none')}>
          <div className="bk-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Puan tablosu</h3>
            <ScoreSheet s={state} />
            <button type="button" className="bk-cta ghost" onClick={() => setPanel('none')}>Kapat</button>
          </div>
        </div>
      )}

      {/* El sonu */}
      {state.phase === 'handEnd' && resultFor === state.dealId && lastLog && (
        <div className="bk-modal-wrap">
          {iWon && <CoinRain />}
          <div className={`bk-modal result ${lastLog.made ? 'made' : 'set'}`}>
            <Bulbs />
            <div className="bk-result-head">
              <span className="bk-result-tag">{lastLog.made ? 'İHALE TUTTU' : 'BATTI'}</span>
              <h3>
                {state.seats[lastLog.bidder].name.replace(/\s*\(Bot\)$/, '')} · {lastLog.bid} el <Suit s={lastLog.trump} />
              </h3>
              <p>
                {team ? 'Takım' : 'İhaleci'} {team ? lastLog.tricks[lastLog.bidder] + lastLog.tricks[partnerOf(lastLog.bidder)] : lastLog.tricks[lastLog.bidder]} el aldı
                {lastLog.made ? '' : `, ${lastLog.bid} gerekiyordu`}.
              </p>
            </div>
            <table className="bk-res-table">
              <thead><tr><th>Oyuncu</th><th>Aldığı</th><th>Bu el</th><th>Toplam</th></tr></thead>
              <tbody>
                {state.seats.map((x, i) => (
                  <tr key={i} className={`${i === lastLog.bidder ? 'bidder' : ''} ${seated && i === my ? 'me' : ''}`}>
                    <td>{x.name.replace(/\s*\(Bot\)$/, '')}{i === lastLog.bidder && <i> ihaleci</i>}</td>
                    <td>{lastLog.tricks[i]}</td>
                    <td className={lastLog.delta[i] > 0 ? 'pos' : lastLog.delta[i] < 0 ? 'neg' : ''}>{lastLog.delta[i] > 0 ? '+' : ''}{lastLog.delta[i]}</td>
                    <td>{state.score[i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="bk-next">{state.round >= state.totalRounds ? 'Sonuç' : `${state.round + 1}. el`} {nextIn} saniye içinde</p>
          </div>
        </div>
      )}

      {/* Oyun sonu */}
      {state.phase === 'finished' && (
        <div className="bk-modal-wrap">
          {iWon && <CoinRain big />}
          <div className="bk-modal result made">
            <Bulbs />
            <div className="bk-result-head">
              <span className="bk-result-tag">OYUN BİTTİ</span>
              <h3>{state.winners.map((i) => state.seats[i].name.replace(/\s*\(Bot\)$/, '')).join(' & ')} kazandı</h3>
              {seated && <p>{state.winners.includes(my) ? 'Tebrikler, masanın galibi sensin!' : 'Bu sefer olmadı. Bir el daha?'}</p>}
            </div>
            <ol className="bk-rank">
              {state.seats.map((x, i) => ({ x, i })).sort((a, b) => state.score[b.i] - state.score[a.i]).map(({ x, i }, k) => (
                <li key={i} className={state.winners.includes(i) ? 'win' : ''}>
                  <span>{k + 1}</span><b>{x.name.replace(/\s*\(Bot\)$/, '')}</b><em>{state.score[i]}</em>
                </li>
              ))}
            </ol>
            <ScoreSheet s={state} />
            <div className="bk-actions">
              {seated && <button type="button" className="bk-cta" onClick={() => void onAction({ type: 'rematch' })}>Yeniden oyna</button>}
              <button type="button" className="bk-cta ghost" onClick={onLeave}>Masadan kalk</button>
            </div>
          </div>
        </div>
      )}

      {lobby}
    </div>
  );
}

function ScoreSheet({ s }: { s: BatakState }) {
  if (!s.log.length) return <p className="bk-empty">Henüz el oynanmadı.</p>;
  return (
    <div className="bk-sheet">
      <table>
        <thead>
          <tr><th>El</th><th>İhale</th>{s.seats.map((x, i) => <th key={i}>{x.name.replace(/\s*\(Bot\)$/, '')}</th>)}</tr>
        </thead>
        <tbody>
          {s.log.map((l) => (
            <tr key={l.round}>
              <td>{l.round}</td>
              <td className={l.made ? 'pos' : 'neg'}>{s.seats[l.bidder].name.replace(/\s*\(Bot\)$/, '').slice(0, 8)} {l.bid}<Suit s={l.trump} /></td>
              {l.delta.map((d, i) => <td key={i} className={d > 0 ? 'pos' : d < 0 ? 'neg' : ''}>{d > 0 ? '+' : ''}{d}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={2}>Toplam</td>{s.score.map((v, i) => <td key={i}>{v}</td>)}</tr>
        </tfoot>
      </table>
    </div>
  );
}

