'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ACT_MS, BET_MS, canDouble, canSplit, CHIPS, handValue, INSURANCE_MS, isNatural, MAX_BET, MIN_BET, REFILL_CHIPS, SEATS,
} from '@/lib/games/blackjack/engine';
import type { BJAction, BJHand, BJSeat, BJState } from '@/lib/games/blackjack/types';
import { PlayingCard } from './Card';
import { Chip, ChipStack } from './Chip';
import { Croupier } from './Croupier';
import { isMuted, setMuted, sfx, startAmbient, stopAmbient, unlockAudio } from './sound';

/** Koltuk merkezleri (felt kutusunun %'si). Koltuk 0 krupiyenin solunda, yani ekranda sağda: ilk o oynar. */
const SEAT_POS = [
  { x: 87, y: 57 }, { x: 76, y: 69 }, { x: 63.5, y: 76 }, { x: 50, y: 79 },
  { x: 36.5, y: 76 }, { x: 24, y: 69 }, { x: 13, y: 57 },
];
const SHOE = { x: 83, y: 11 };
const ASPECT = 0.5875;
const fmt = (n: number) => n.toLocaleString('tr-TR');

function useNow(now: () => number, active: boolean) {
  const [t, setT] = useState(() => now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setT(now()), 140);
    return () => window.clearInterval(id);
  }, [now, active]);
  return t;
}

function totalLabel(cards: { c: number }[]) {
  const { total, soft } = handValue(cards);
  return soft && total < 21 && total > 11 ? `${total - 10}/${total}` : String(total);
}

const RESULT_TEXT: Record<string, string> = { blackjack: 'BLACKJACK', win: 'KAZANDI', push: 'BERABERE', lose: 'KAYBETTİ', bust: 'BATTI' };

function HandView({ hand, active, showTotal, from, resultsOn }: {
  hand: BJHand; active: boolean; showTotal: boolean; from: { x: number; y: number }; resultsOn: boolean;
}) {
  const natural = isNatural(hand);
  const v = handValue(hand.cards).total;
  return (
    <div className={`bj-hand ${active ? 'active' : ''} ${hand.done ? 'done' : ''} ${resultsOn ? `res-${hand.result}` : ''}`}>
      <div className="bj-cards">
        {hand.cards.map((k, i) => <PlayingCard key={i} c={k.c} delay={k.o} from={from} />)}
      </div>
      {showTotal && hand.cards.length > 0 && !(resultsOn && hand.result) && (
        <span className={`bj-total ${v > 21 ? 'bust' : v === 21 ? 'twenty1' : ''}`}>
          {natural ? 'BJ' : v > 21 ? `${v} · BATTI` : totalLabel(hand.cards)}
        </span>
      )}
      {resultsOn && hand.result && <span className={`bj-badge ${hand.result}`}>{RESULT_TEXT[hand.result]}</span>}
      <div className="bj-hand-bet">
        {hand.bet > 0 && <ChipStack amount={hand.bet} size="2.1cqw" />}
        {hand.doubled && <em>2×</em>}
      </div>
    </div>
  );
}

function SeatView({ i, seat, state, me, t, onSit, canSit }: {
  i: number; seat: BJSeat | null; state: BJState; me: boolean; t: number; onSit: () => void; canSit: boolean;
}) {
  const pos = SEAT_POS[i];
  const from = { x: SHOE.x - pos.x, y: (SHOE.y - (pos.y - 9)) * ASPECT };
  const turn = state.phase === 'playing' && state.turn?.seat === i;
  const showTotal = t >= state.startAt;
  const results = state.phase === 'payout';
  return (
    <div className={`bj-seat ${me ? 'me' : ''} ${turn ? 'turn' : ''} ${seat ? 'taken' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
      {seat && seat.hands.length > 0 && (
        <div className="bj-hands">
          {seat.hands.map((h, hi) => (
            <HandView key={hi} hand={h} from={from} showTotal={showTotal}
              active={turn && state.turn?.hand === hi && seat.hands.length > 1} resultsOn={results} />
          ))}
        </div>
      )}
      <div className="bj-spot">
        <span className="bj-spot-no">{i + 1}</span>
        {seat && seat.bet > 0 && <span className="bj-spot-chips"><ChipStack amount={seat.bet} /></span>}
        {seat && seat.insurance ? <span className="bj-ins" title="Sigorta"><Chip v={50} size="1.5cqw" /><i>SİGORTA {seat.insurance}</i></span> : null}
        {!seat && canSit && <button type="button" className="bj-sit" onClick={onSit}>OTUR</button>}
        {turn && <span className="bj-turn-ring" />}
      </div>
      {seat && (
        <div className="bj-plate">
          <span className="bj-av">{seat.name.slice(0, 1).toUpperCase()}</span>
          <span className="bj-nm"><b>{seat.name}</b><small>{fmt(seat.chips)}</small></span>
        </div>
      )}
      {seat && results && seat.hands.length > 0 && (
        <span className={`bj-delta ${seat.delta > 0 ? 'pos' : seat.delta < 0 ? 'neg' : 'zero'}`}>
          {seat.delta > 0 ? `+${fmt(seat.delta)}` : seat.delta < 0 ? `−${fmt(-seat.delta)}` : '±0'}
        </span>
      )}
      {seat?.ready && state.phase === 'betting' && <span className="bj-ready">HAZIR</span>}
    </div>
  );
}

function speech(state: BJState, me: BJSeat | null, t: number): string {
  const name = (i: number) => state.seats[i]?.name ?? '';
  switch (state.phase) {
    case 'betting': {
      const bets = state.seats.some((s) => s && s.bet > 0);
      if (!state.seats.some(Boolean)) return 'Masamıza hoş geldiniz. Bir koltuğa buyurun.';
      if (!bets) return 'Bahisleriniz lütfen.';
      return state.deadline && state.deadline - t < 5000 ? 'Son bahisler… artık bahis yok!' : 'Bahisleriniz lütfen.';
    }
    case 'insurance': return t < state.startAt ? 'Kartlar dağıtılıyor.' : 'Krupiyede As var. Sigorta isteyen var mı?';
    case 'playing': {
      if (t < state.startAt) return state.shuffled ? 'Deste karıldı. Kartlar dağıtılıyor.' : 'Kartlar dağıtılıyor.';
      const seat = state.turn ? state.seats[state.turn.seat] : null;
      if (!seat) return '';
      return seat.userId === me?.userId ? 'Sıra sizde. Kart mı, yeter mi?' : `${name(state.turn!.seat)}, sıra sizde.`;
    }
    case 'dealer': {
      const top = state.dealer.cards.length === 2 && handValue(state.dealer.cards).total === 21;
      return top ? 'Krupiye blackjack yaptı!' : 'Krupiye kartını açıyor.';
    }
    case 'payout': {
      const dv = handValue(state.dealer.cards).total;
      if (dv > 21) return `Krupiye battı: ${dv}. Kazananlara ödeme yapılıyor.`;
      return `Krupiye ${dv} ile durdu. Ödemeler yapılıyor.`;
    }
  }
}

function useCasinoSound(state: BJState, myUser: string) {
  const prev = useRef<BJState | null>(null);
  const first = useRef(true);
  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (first.current) { first.current = false; return; }
    if (!p || p.version === state.version) return;
    if (state.round !== p.round) {
      if (state.shuffled) sfx.shuffle();
      const offs: number[] = [];
      state.seats.forEach((s) => s?.hands.forEach((h) => h.cards.forEach((k) => offs.push(k.o))));
      state.dealer.cards.forEach((k) => offs.push(k.o));
      offs.sort((a, b) => a - b).slice(0, 18).forEach((o) => sfx.card(o / 1000 + (state.shuffled ? 0.9 : 0)));
      return;
    }
    state.seats.forEach((s, i) => {
      const o = p.seats[i];
      if (!s) return;
      if (o && s.bet > o.bet && s.userId !== myUser) sfx.chip();
      const n = s.hands.reduce((a, h) => a + h.cards.length, 0);
      const m = o ? o.hands.reduce((a, h) => a + h.cards.length, 0) : 0;
      if (n > m && p.round === state.round) sfx.card();
    });
    if (state.phase === 'dealer' && p.phase !== 'dealer') {
      sfx.flip(0.5);
      state.dealer.cards.slice(2).forEach((k) => sfx.card(k.o / 1000));
    }
    if (state.phase === 'payout' && p.phase !== 'payout') {
      const mine = state.seats.find((s) => s?.userId === myUser);
      const hs = mine?.hands ?? [];
      if (hs.some((h) => h.result === 'blackjack')) sfx.blackjack();
      else if (mine && mine.delta > 0) sfx.win();
      else if (hs.length && hs.every((h) => h.result === 'bust')) sfx.bust();
      else if (mine && mine.delta < 0) sfx.lose();
      else if (hs.length) sfx.push();
    }
    const mySeat = state.seats.findIndex((s) => s?.userId === myUser);
    if (mySeat >= 0 && state.phase === 'playing' && state.turn?.seat === mySeat &&
      (p.turn?.seat !== mySeat || p.turn?.hand !== state.turn.hand)) sfx.turn();
  }, [state, myUser]);
}

export function BlackjackTable({ state, userId, now, onAction, onLeaveTable }: {
  state: BJState;
  userId: string;
  now: () => number;
  onAction: (a: Omit<BJAction, 'name' | 'chips' | 'userId'> | { type: string; [k: string]: unknown }) => void;
  onLeaveTable: () => void;
}) {
  const t = useNow(now, true);
  const my = state.seats.findIndex((s) => s?.userId === userId);
  const me = my >= 0 ? state.seats[my] : null;
  const [muted, setMutedState] = useState(() => isMuted());
  useCasinoSound(state, userId);
  useEffect(() => {
    if (!muted) startAmbient();
    return () => stopAmbient();
  }, [muted]);

  const dealerCards = state.dealer.cards;
  const dealerFrom = { x: SHOE.x - 50, y: (SHOE.y - 24) * ASPECT };
  const dealerVisible = useMemo(() => {
    if (state.phase === 'payout') return dealerCards;
    if (state.phase === 'dealer') return dealerCards.filter((k, i) => i === 0 || t - state.dealerAt >= k.o + 350);
    return dealerCards.slice(0, 1);
  }, [state.phase, state.dealerAt, dealerCards, t]);
  const showDealerTotal = t >= state.startAt && dealerVisible.length > 0 && state.phase !== 'betting';
  const dealerBJ = state.phase !== 'playing' && dealerCards.length === 2 && handValue(dealerCards).total === 21;

  const myTurn = !!me && state.phase === 'playing' && state.turn?.seat === my && t >= state.startAt;
  const hand = myTurn && state.turn ? me!.hands[state.turn.hand] : null;
  const total = state.phase === 'betting' ? BET_MS : state.phase === 'insurance' ? INSURANCE_MS : state.phase === 'playing' ? ACT_MS : 0;
  const left = state.deadline > 0 && total ? Math.max(0, state.deadline - t) : 0;
  const pct = total && state.deadline > 0 ? Math.min(100, (left / total) * 100) : 0;
  const act = (a: { type: string; [k: string]: unknown }) => { unlockAudio(); onAction(a); };
  // Fiş tıklamaları anında görünür; sunucuya kısa bir bekleyişten sonra tek bahis olarak gider
  // (her tıklama ayrı istek olunca masa ağırlaşıp "takılıyordu").
  const serverBet = me?.bet ?? 0;
  const [draft, setDraft] = useState<{ round: number; amount: number } | null>(null);
  const draftOn = !!draft && draft.round === state.round && state.phase === 'betting' && !!me && !me.ready;
  const bet = draftOn ? draft!.amount : serverBet;
  const avail = me ? me.chips + serverBet - bet : 0;
  const betTimer = useRef(0);
  const pendingBet = useRef<number | null>(null);
  const flushBet = () => {
    window.clearTimeout(betTimer.current);
    const amount = pendingBet.current;
    pendingBet.current = null;
    if (amount !== null) act({ type: 'bet', amount });
  };
  useEffect(() => () => window.clearTimeout(betTimer.current), []);
  const setBet = (amount: number, now = false) => {
    setDraft({ round: state.round, amount });
    pendingBet.current = amount;
    window.clearTimeout(betTimer.current);
    if (now) flushBet();
    else betTimer.current = window.setTimeout(flushBet, 450);
  };
  const addBet = (v: number) => {
    if (!me) return;
    const next = Math.min(MAX_BET, bet + v);
    if (next === bet || next - serverBet > me.chips) return;
    unlockAudio();
    sfx.chip();
    setBet(next);
  };
  const needsRebuy = !!me && state.phase === 'betting' && bet === 0 && me.chips < MIN_BET;
  const insCost = me && me.hands[0] ? Math.floor(me.hands[0].bet / 2) : 0;
  const talk = speech(state, me, t);
  const waitingText = (() => {
    if (!me) return 'Bir koltuğa otur, bahsini koy, kartlar dağıtılsın.';
    if (state.phase === 'betting') return me.ready ? 'Bahsin tamam. Diğer oyuncular bekleniyor…' : 'Fişlerini seç, bahsini koy.';
    if (me.hands.length === 0) return 'Bu el seyrediyorsun. Sonraki el için bahis koyabilirsin.';
    if (state.phase === 'playing' && t < state.startAt) return 'Kartlar dağıtılıyor…';
    if (state.phase === 'playing') return `Sıra ${state.seats[state.turn?.seat ?? 0]?.name ?? ''} oyuncuda.`;
    if (state.phase === 'dealer') return 'Krupiye oynuyor…';
    if (state.phase === 'insurance') return 'Sigorta kararı bekleniyor…';
    return 'El bitti. Yeni bahisler birazdan.';
  })();

  return (
    <div className="bj-room" onPointerDown={unlockAudio}>
      <div className="bj-lamps" aria-hidden><i /><i /><i /></div>
      <div className="bj-neon" aria-hidden><span>KULE</span> CASINO</div>
      <div className="bj-stage">
        <div className="bj-rail">
          <div className="bj-felt">
            <svg className="bj-print" viewBox="0 0 1000 625" aria-hidden>
              <defs>
                <path id="bj-arc1" d="M 170 300 Q 500 380 830 300" />
                <path id="bj-arc2" d="M 210 340 Q 500 418 790 340" />
              </defs>
              <text className="pr-big"><textPath href="#bj-arc1" startOffset="50%" textAnchor="middle">BLACKJACK PAYS 3 TO 2</textPath></text>
              <text className="pr-small"><textPath href="#bj-arc2" startOffset="50%" textAnchor="middle">INSURANCE PAYS 2 TO 1  ·  DEALER STANDS ON ALL 17</textPath></text>
              <path className="pr-line" d="M 130 270 Q 500 350 870 270" />
              <text className="pr-wm" x="500" y="205" textAnchor="middle">21</text>
            </svg>

            <div className="bj-tray" aria-hidden>
              {[...CHIPS].map((v) => <span key={v} className="bj-tray-col">{Array.from({ length: 4 }, (_, i) => <span key={i} style={{ bottom: `${i * 0.28}cqw` }}><Chip v={v} size="2.1cqw" /></span>)}</span>)}
            </div>
            <div className="bj-croupier-wrap"><Croupier talking={state.phase === 'betting' || state.phase === 'dealer'} /></div>
            <div className={`bj-bubble ${talk ? 'on' : ''}`} key={talk}>{talk}</div>

            <div className="bj-shoe" aria-hidden>
              <span className="bj-shoe-body" />
              <span className="bj-shoe-cards" />
              {state.shuffled && state.phase !== 'betting' && <em>YENİ DESTE</em>}
            </div>
            <div className="bj-discard" aria-hidden><span /><span /><span /></div>

            <div className="bj-dealer">
              <div className="bj-cards dealer">
                {dealerCards.length > 0 && <PlayingCard c={dealerCards[0].c} delay={dealerCards[0].o} from={dealerFrom} />}
                {state.dealer.hole && <PlayingCard back delay={dealerCards.length ? dealerCards[0].o + 520 : 520} from={dealerFrom} />}
                {dealerCards.slice(1).map((k, i) => <PlayingCard key={i} c={k.c} delay={k.o} flip={!!k.f} from={dealerFrom} />)}
              </div>
              {showDealerTotal && (
                <span className={`bj-total dealer ${handValue(dealerVisible).total > 21 ? 'bust' : ''}`}>
                  {dealerBJ && dealerVisible.length === 2 ? 'BLACKJACK' : handValue(dealerVisible).total > 21 ? `${handValue(dealerVisible).total} · BATTI` : totalLabel(dealerVisible)}
                </span>
              )}
            </div>

            {Array.from({ length: SEATS }, (_, i) => (
              <SeatView key={i} i={i} seat={state.seats[i]} state={state} me={i === my} t={t}
                canSit={!me} onSit={() => act({ type: 'sit', seat: i })} />
            ))}
          </div>
        </div>
      </div>

      <div className="bj-timer"><i className={myTurn || pct < 25 ? 'hot' : ''} style={{ width: `${pct}%`, opacity: pct ? 1 : 0 }} /></div>

      <footer className="bj-hud">
        <div className="bj-hud-left">
          <div className="bj-wallet"><small>FİŞ</small><b>{me ? fmt(state.phase === 'betting' ? avail : me.chips) : '—'}</b></div>
          <div className="bj-wallet"><small>BAHİS</small><b>{me ? fmt(bet + (me.hands.reduce((a, h) => a + h.bet, 0))) : '—'}</b></div>
        </div>

        <div className="bj-hud-center">
          {me && state.phase === 'betting' && !needsRebuy && (
            <>
              <div className="bj-rack">
                {CHIPS.map((v) => <Chip key={v} v={v} size="4.2rem" onClick={() => addBet(v)} disabled={me.ready || v > avail || bet + v > MAX_BET} />)}
              </div>
              <div className="bj-btns">
                <button type="button" className="bj-btn ghost" disabled={bet === 0 || me.ready} onClick={() => setBet(0, true)}>Temizle</button>
                <button type="button" className="bj-btn ghost" disabled={me.ready || me.lastBet <= 0 || me.lastBet > me.chips + serverBet || me.lastBet === bet}
                  onClick={() => setBet(Math.min(me.lastBet, me.chips + serverBet), true)}>
                  Tekrarla {me.lastBet > 0 ? fmt(me.lastBet) : ''}
                </button>
                <button type="button" className="bj-btn gold" disabled={bet < MIN_BET || me.ready} onClick={() => { flushBet(); act({ type: 'ready' }); }}>
                  {me.ready ? 'Bekleniyor…' : 'DAĞIT'}
                </button>
              </div>
            </>
          )}
          {needsRebuy && (
            <div className="bj-btns">
              <span className="bj-note">Fişin bitti.</span>
              <button type="button" className="bj-btn gold" onClick={() => act({ type: 'rebuy' })}>Kasadan {fmt(REFILL_CHIPS)} fiş al</button>
            </div>
          )}
          {me && state.phase === 'insurance' && me.insurance === null && (
            <div className="bj-btns">
              <span className="bj-note">Sigorta ister misin? <b>{fmt(insCost)}</b> · kazanırsa 2:1</span>
              <button type="button" className="bj-btn gold" onClick={() => act({ type: 'insurance', take: true })}>Evet</button>
              <button type="button" className="bj-btn ghost" onClick={() => act({ type: 'insurance', take: false })}>Hayır</button>
            </div>
          )}
          {hand && me && (
            <div className="bj-btns actions">
              <button type="button" className="bj-act hit" onClick={() => act({ type: 'hit' })}><b>KART</b><small>Hit</small></button>
              <button type="button" className="bj-act stand" onClick={() => act({ type: 'stand' })}><b>YETER</b><small>Stand</small></button>
              <button type="button" className="bj-act dbl" disabled={!canDouble(me, hand)} onClick={() => act({ type: 'double' })}><b>KATLA</b><small>Double</small></button>
              <button type="button" className="bj-act spl" disabled={!canSplit(me, hand)} onClick={() => act({ type: 'split' })}><b>BÖL</b><small>Split</small></button>
            </div>
          )}
          {!(me && state.phase === 'betting' && !needsRebuy) && !needsRebuy && !hand &&
            !(me && state.phase === 'insurance' && me.insurance === null) && <p className="bj-wait">{waitingText}</p>}
        </div>

        <div className="bj-hud-right">
          <button type="button" className="bj-icon" aria-label={muted ? 'Sesi aç' : 'Sesi kapat'} onClick={() => { unlockAudio(); setMuted(!muted); setMutedState(!muted); }}>
            {muted ? '🔇' : '🔊'}
          </button>
          {me && <button type="button" className="bj-btn ghost small" onClick={onLeaveTable}>Masadan kalk</button>}
        </div>
      </footer>
    </div>
  );
}
