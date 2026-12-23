'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, History, LogOut, Volume2, VolumeX } from 'lucide-react';
import { PokerScene, type Anchors } from './three/scene';
import { drawFace } from './three/textures';
import { isMuted, setMuted, sfx, startAmbient, stopAmbient, unlockAudio } from '@/components/games/blackjack/sound';
import {
  AUTO_MS, bare, canAct, holeOpen, LEVELS, live, options, potTotal, seatOf, TURN_MS,
} from '@/lib/games/poker/engine';
import { bestHand, equityKnown, handName } from '@/lib/games/poker/hand';
import type { LastMove, PokerSeat, PokerState } from '@/lib/games/poker/types';

type Act = (a: { type: string; [k: string]: unknown }) => Promise<boolean>;
const fmt = (n: number) => Math.round(n).toLocaleString('tr-TR');
const RESULT_DELAY_MS = 1500;
const RANK_TR = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Vale', 'Kız', 'Papaz', 'As'];

const faceCache = new Map<number, string>();
function faceUrl(c: number) {
  let u = faceCache.get(c);
  if (!u) { u = drawFace(c).toDataURL('image/png'); faceCache.set(c, u); }
  return u;
}
function MiniCard({ c }: { c: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pk-mini" src={faceUrl(c)} alt="" draggable={false} />;
}

function useNow(now: () => number, every = 250) {
  const [t, setT] = useState(() => now());
  useEffect(() => {
    const id = window.setInterval(() => setT(now()), every);
    return () => window.clearInterval(id);
  }, [now, every]);
  return t;
}

const MOVE_LABEL: Record<LastMove['kind'], string> = {
  fold: 'Çekildi', check: 'Pas', call: 'Gördü', bet: 'Bahis', raise: 'Artırdı', allin: 'ALL-IN', sb: 'Küçük kör', bb: 'Büyük kör',
};

/** Okunur başlangıç eli: "Çift As", "As–Papaz aynı renk". */
function preflopName(h: number[]) {
  const [a, b] = h;
  const ra = a % 13, rb = b % 13;
  if (ra === rb) return `Çift ${RANK_TR[ra]}`;
  const hi = Math.max(ra, rb), lo = Math.min(ra, rb);
  return `${RANK_TR[hi]}–${RANK_TR[lo]}${Math.floor(a / 13) === Math.floor(b / 13) ? ', aynı renk' : ''}`;
}

/* ───────── oyuncu kartı ───────── */

function Plate({ s, seat, rel, at, t, me, canSit, onSit, equity, showResult }: {
  s: PokerState; seat: number; rel: number; at?: { x: number; y: number }; t: number; me: boolean;
  canSit: boolean; onSit: () => void; equity?: number; showResult: boolean;
}) {
  const x: PokerSeat = s.seats[seat];
  const open = x.type === 'open';
  const acting = s.phase === 'betting' && s.turn === seat;
  const total = acting && x.type === 'human' ? (x.auto ? AUTO_MS : TURN_MS) : 0;
  const left = acting && x.type === 'human' && s.deadline ? Math.max(0, s.deadline - t) : 0;
  const pct = total ? Math.min(1, left / total) : acting ? 1 : 0;
  const inGame = s.phase !== 'lobby' && s.phase !== 'finished';
  const folded = inGame && (!s.inHand[seat] || s.folded[seat]);
  const winner = showResult && s.phase === 'handEnd' && !!s.result?.pots.some((p) => p.winners.includes(seat));
  const net = s.result?.net[seat] ?? 0;
  const mv = s.last[seat];
  const name = open ? 'Boş koltuk' : bare(x.name);
  const style = rel === 0 || !at ? undefined : { left: at.x, top: at.y };
  const handLabel = showResult && s.phase === 'handEnd' ? s.result?.names[seat] : null;
  const role = inGame && s.inHand[seat] ? (seat === s.button ? 'D' : seat === s.sbSeat ? 'SB' : seat === s.bbSeat ? 'BB' : '') : '';
  return (
    <div className={`pk-plate r${rel} ${acting ? 'is-acting' : ''} ${folded ? 'is-folded' : ''} ${winner ? 'is-winner' : ''} ${me ? 'is-me' : ''} ${open ? 'is-open' : ''} ${x.out ? 'is-out' : ''}`} style={style}>
      <div className="bk-ava pk-ava" style={{ ['--p' as string]: pct }}>
        <span>{open ? '?' : name.slice(0, 1).toUpperCase()}</span>
        {role && <i className={`pk-role ${role === 'D' ? 'd' : ''}`}>{role}</i>}
      </div>
      <div className="pk-plate-body">
        <b>{name}</b>
        <span className="pk-stack">{open ? (s.mode === 'cash' && inGame ? 'Oturabilirsin' : '—') : x.out ? `Elendi · ${x.place}.` : fmt(x.stack)}</span>
        <div className="bk-plate-tags">
          {x.type === 'bot' && <em className="bot">BOT</em>}
          {x.auto && <em className="auto">UZAKTA</em>}
          {s.allIn[seat] && inGame && <em className="allin">ALL-IN</em>}
          {acting && total > 0 && <em className="clock">{Math.ceil(left / 1000)}</em>}
        </div>
      </div>
      {mv && inGame && s.phase !== 'handEnd' && (
        <span key={`${mv.kind}-${mv.at}`} className={`pk-move ${mv.kind}`}>{MOVE_LABEL[mv.kind]}{mv.kind !== 'fold' && mv.kind !== 'check' && mv.to > 0 ? ` ${fmt(mv.to)}` : ''}</span>
      )}
      {equity !== undefined && <span className="pk-eq">%{Math.round(equity * 100)}</span>}
      {handLabel && <span className={`pk-hand ${winner ? 'win' : ''}`}>{handLabel}</span>}
      {winner && net > 0 && <span className="pk-net">+{fmt(net)}</span>}
      {canSit && <button type="button" className="bk-sit" onClick={onSit}>{open ? 'Otur' : 'Yerine otur'}</button>}
    </div>
  );
}

/* ───────── bahis paneli ───────── */

function ActionBar({ s, my, t, hand, onMove }: { s: PokerState; my: number; t: number; hand: string; onMove: (kind: string, to?: number) => void }) {
  const o = options(s, my);
  const pot = potTotal(s);
  const opening = s.currentBet === 0;
  const preset = (frac: number) => {
    const raw = opening ? pot * frac : s.currentBet + (pot + o.toCall) * frac;
    return Math.max(o.minTo, Math.min(o.maxTo, Math.round(raw / s.sb) * s.sb));
  };
  const [amount, setAmount] = useState(o.minTo);
  const val = Math.max(o.minTo, Math.min(o.maxTo, amount));
  const left = Math.max(0, s.deadline - t);
  const allInNow = val >= o.maxTo;
  const presets: [string, number][] = s.street === 'preflop' && opening === false && s.currentBet <= s.bb
    ? [['2.5 BB', Math.round(s.bb * 2.5)], ['3 BB', s.bb * 3], ['4 BB', s.bb * 4], ['Pot', preset(1)]]
    : [['½ Pot', preset(0.5)], ['¾ Pot', preset(0.75)], ['Pot', preset(1)]];
  return (
    <div className="pk-bar">
      <div className="pk-bar-top">
        <span className="pk-bar-title">Sıra sende</span>
        {hand && <span className="pk-bar-hand">{hand}</span>}
        <span className="pk-bar-info">Pot <b>{fmt(pot)}</b>{o.toCall > 0 && <> · Görmek için <b>{fmt(o.callAmt)}</b></>}</span>
        <span className="bk-count">{Math.ceil(left / 1000)}</span>
      </div>
      {o.canRaise && (
        <div className="pk-raise">
          <div className="pk-presets">
            {presets.map(([label, v]) => (
              <button key={label} type="button" disabled={v < o.minTo || v > o.maxTo} className={val === v ? 'on' : ''} onClick={() => setAmount(v)}>{label}</button>
            ))}
            <button type="button" className={allInNow ? 'on' : ''} onClick={() => setAmount(o.maxTo)}>All-in</button>
          </div>
          <div className="pk-slider">
            <button type="button" aria-label="Azalt" onClick={() => setAmount(Math.max(o.minTo, val - s.bb))}>−</button>
            <input type="range" min={o.minTo} max={o.maxTo} step={s.sb} value={val} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Miktar" />
            <button type="button" aria-label="Artır" onClick={() => setAmount(Math.min(o.maxTo, val + s.bb))}>+</button>
            <input
              className="pk-amount" type="number" inputMode="numeric" min={o.minTo} max={o.maxTo} value={val}
              onChange={(e) => setAmount(Number(e.target.value) || o.minTo)} aria-label="Miktarı yaz"
            />
          </div>
        </div>
      )}
      <div className="pk-moves">
        <button type="button" className="fold" onClick={() => onMove('fold')}>Çekil</button>
        {o.canCheck
          ? <button type="button" className="check" onClick={() => onMove('check')}>Pas</button>
          : <button type="button" className="call" onClick={() => onMove(o.callAmt >= s.seats[my].stack ? 'allin' : 'call')}>{o.callAmt >= s.seats[my].stack ? 'All-in' : 'Gör'} <b>{fmt(o.callAmt)}</b></button>}
        {o.canRaise && (
          <button type="button" className={`raise ${allInNow ? 'shove' : ''}`} onClick={() => onMove(allInNow ? 'allin' : 'raise', val)}>
            {allInNow ? 'ALL-IN' : opening ? 'Bahis' : 'Artır'} <b>{fmt(allInNow ? o.maxTo : val)}</b>
          </button>
        )}
      </div>
    </div>
  );
}

type Pre = 'checkfold' | 'check' | 'call' | null;

interface Banner { id: number; title: ReactNode; sub?: ReactNode; big?: boolean; tone?: 'gold' | 'red' | 'green' }

/* ───────── masa ───────── */

export function PokerTable({ state, userId, now, active, onAction, onBack, onLeave, onTakeSeat, lobby }: {
  state: PokerState;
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
  const s = state;
  const n = s.seats.length;
  const myReal = seatOf(s, userId);
  const seated = myReal >= 0;
  const my = seated ? myReal : 0;
  const rel = useCallback((seat: number) => (seat - my + n) % n, [my, n]);
  const hole = s.holes[my] ?? [];
  const open = seated && holeOpen(hole);
  const myTurn = seated && s.phase === 'betting' && s.turn === my;
  const inGame = s.phase !== 'lobby' && s.phase !== 'finished';

  /* three.js sahnesi */
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PokerScene | null>(null);
  const [anchors, setAnchors] = useState<Anchors | null>(null);
  const [hint, setHint] = useState('');
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let sc: PokerScene;
    try {
      sc = new PokerScene(host, { onLayout: setAnchors });
    } catch {
      const f = requestAnimationFrame(() => setHint('Tarayıcın 3B çizimi desteklemiyor.'));
      return () => cancelAnimationFrame(f);
    }
    sceneRef.current = sc;
    const ro = new ResizeObserver(() => sc.resize());
    ro.observe(host);
    return () => { ro.disconnect(); sc.dispose(); sceneRef.current = null; };
  }, []);
  useEffect(() => { sceneRef.current?.setActive(active); }, [active]);
  /* Dar ekranda bahis paneli kartlarımın üstüne gelirse kartlar yukarı kalkar. */
  const barRef = useRef<HTMLDivElement>(null);
  const [lift, setLift] = useState(0);
  const barOpen = myTurn && open;
  useEffect(() => {
    const el = barRef.current;
    const host = hostRef.current;
    if (!el || !host) { const f = requestAnimationFrame(() => setLift(0)); return () => cancelAnimationFrame(f); }
    const bar = el.firstElementChild as HTMLElement | null;
    const measure = () => setLift(host.clientWidth < 1100 && bar ? bar.offsetHeight + 8 : 0);
    const ro = new ResizeObserver(measure);
    ro.observe(bar ?? el);
    ro.observe(host);
    measure();
    return () => ro.disconnect();
  }, [barOpen]);
  useEffect(() => { sceneRef.current?.update({ state: s, my, seated: seated && open, lift }); }, [s, my, seated, open, lift]);
  useEffect(() => { if (!hint) return; const id = window.setTimeout(() => setHint(''), 2600); return () => window.clearTimeout(id); }, [hint]);

  /* Hamleler: biri sürerken ikincisi gönderilmez. */
  const [pending, setPending] = useState(false);
  const move = useCallback(async (kind: string, to?: number) => {
    if (pending) return;
    setPending(true);
    if (kind === 'fold') sfx.card(); else if (kind === 'check') sfx.tick(); else sfx.chips();
    await onAction(to !== undefined ? { type: 'move', kind, to } : { type: 'move', kind });
    setPending(false);
  }, [onAction, pending]);

  /* Ön seçim: sıra gelince otomatik uygulanır. */
  const [pre, setPre] = useState<{ kind: Pre; deal: number; street: string; bet: number }>({ kind: null, deal: 0, street: '', bet: 0 });
  const preKind: Pre = pre.deal === s.dealId && pre.street === s.street && (pre.kind === 'checkfold' || pre.bet === s.currentBet) ? pre.kind : null;
  const preRef = useRef(preKind);
  useEffect(() => { preRef.current = preKind; }, [preKind]);
  useEffect(() => {
    if (!myTurn) return;
    const k = preRef.current;
    if (!k) return;
    const o = options(s, my);
    const id = window.setTimeout(() => {
      setPre({ kind: null, deal: 0, street: '', bet: 0 });
      if (k === 'checkfold') void move(o.canCheck ? 'check' : 'fold');
      else if (k === 'check' && o.canCheck) void move('check');
      else if (k === 'call') void move(o.canCheck ? 'check' : o.callAmt >= s.seats[my].stack ? 'allin' : 'call');
    }, 380);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, s.version]);
  const togglePre = (k: Pre) => setPre(preKind === k ? { kind: null, deal: 0, street: '', bet: 0 } : { kind: k, deal: s.dealId, street: s.street, bet: s.currentBet });

  /* Ses ve duyurular: durum farkından üretilir. */
  const [muted, setMute] = useState(() => isMuted());
  const [banner, setBanner] = useState<Banner | null>(null);
  const bannerId = useRef(0);
  const say = useCallback((b: Omit<Banner, 'id'>) => setBanner({ ...b, id: ++bannerId.current }), []);
  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(() => setBanner(null), banner.big ? 2300 : 1600);
    return () => window.clearTimeout(id);
  }, [banner]);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach((id) => window.clearTimeout(id)); }, []);
  const later = useCallback((ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); }, []);

  const prev = useRef<PokerState | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = s;
    if (!p || p.seats.length !== s.seats.length && p.phase !== 'lobby') return;
    const name = (i: number) => bare(s.seats[i]?.name ?? '');
    if (s.dealId !== p.dealId && s.phase !== 'lobby') {
      sfx.shuffle();
      const cnt = s.inHand.filter(Boolean).length * 2;
      for (let i = 0; i < cnt; i++) sfx.card(0.35 + i * 0.12);
      if (s.mode === 'tournament' && s.level !== p.level && p.phase !== 'lobby') say({ title: 'Körler yükseldi', sub: `${fmt(s.sb)} / ${fmt(s.bb)}`, big: true, tone: 'gold' });
      return;
    }
    if (s.board.length > p.board.length) {
      const k = s.board.length - p.board.length;
      for (let i = 0; i < k; i++) sfx.flip(0.3 + i * 0.2);
      const label = s.board.length === 3 ? 'FLOP' : s.board.length === 4 ? 'TURN' : 'RIVER';
      const runout = s.shown.some(Boolean) && s.phase !== 'betting';
      say({ title: label, big: runout, tone: runout ? 'red' : undefined });
    }
    s.seats.forEach((_, i) => {
      const a = s.last[i], b = p.last[i];
      if (!a || (b && a.at === b.at)) return;
      if (a.kind === 'allin') { say({ title: 'ALL-IN!', sub: `${name(i)} · ${fmt(a.to)}`, big: true, tone: 'red' }); sfx.chips(); later(160, () => sfx.chips()); }
      else if (i !== my || !seated) {
        if (a.kind === 'fold') sfx.card(); else if (a.kind === 'check') sfx.tick(); else if (a.kind !== 'sb' && a.kind !== 'bb') sfx.chips();
      }
    });
    if (s.phase === 'handEnd' && p.phase !== 'handEnd' && s.result) {
      const r = s.result;
      const winners = [...new Set(r.pots.flatMap((x) => x.winners))];
      const iWon = seated && winners.includes(my);
      const total = r.pots.reduce((a, x) => a + x.amount, 0);
      later(r.uncontested ? 600 : RESULT_DELAY_MS, () => {
        if (iWon) sfx.win(); else sfx.chips();
        say({
          title: iWon ? 'Potu kazandın!' : `${winners.map(name).join(' & ')} kazandı`,
          sub: r.uncontested ? `${fmt(total)} fiş · herkes çekildi` : `${r.pots[0].hand} · ${fmt(total)} fiş`,
          big: !r.uncontested, tone: iWon ? 'green' : 'gold',
        });
      });
    }
    if (s.flash && s.flash.at !== p.flash?.at) {
      const f = s.flash;
      later(400, () => { say({ title: f.text === 'Blöftü!' ? 'BLÖF!' : f.text, sub: `${name(f.seat)} kartlarını gösterdi`, big: true, tone: f.text === 'Blöftü!' ? 'red' : 'gold' }); sfx.flip(); });
    }
    s.seats.forEach((x, i) => {
      const was = p.seats[i];
      if (!was) return;
      if (x.out && !was.out) later(2600, () => say({ title: `${name(i)} elendi`, sub: `${x.place}. sırada bitirdi`, tone: 'red' }));
      if (x.type === 'human' && (was.type !== 'human' || was.userId !== x.userId) && s.phase !== 'lobby') say({ title: `${name(i)} masaya oturdu`, tone: 'green' });
    });
    if (s.phase === 'finished' && p.phase !== 'finished') {
      if (seated && s.seats[my].place === 1) sfx.blackjack(); else sfx.lose();
    }
    if (seated && myTurn && !(p.phase === 'betting' && p.turn === my)) sfx.turn();
  }, [s, my, seated, myTurn, say, later]);

  // Kumarhane uğultusu
  useEffect(() => {
    if (!active || muted) { stopAmbient(); return; }
    const on = () => { unlockAudio(); startAmbient(); };
    window.addEventListener('pointerdown', on, { once: true });
    startAmbient();
    return () => { window.removeEventListener('pointerdown', on); stopAmbient(); };
  }, [active, muted]);

  const secLeft = myTurn && s.deadline ? Math.ceil((s.deadline - t) / 1000) : 99;
  useEffect(() => { if (secLeft <= 5 && secLeft > 0) sfx.tick(); }, [secLeft]);

  /* Showdown sonucu kartlar dönünce görünür. */
  const [resultFor, setResultFor] = useState(-1);
  useEffect(() => {
    if (s.phase !== 'handEnd') return;
    const id = window.setTimeout(() => setResultFor(s.dealId), s.result?.uncontested ? 500 : RESULT_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [s.phase, s.dealId, s.result?.uncontested]);
  const showResult = s.phase === 'handEnd' && resultFor === s.dealId;

  /* All-in'de kazanma yüzdeleri */
  const liveShown = inGame ? s.seats.map((_, i) => i).filter((i) => live(s, i) && s.shown[i] && holeOpen(s.holes[i])) : [];
  const runout = s.phase === 'deal' && liveShown.length >= 2 && liveShown.length === s.seats.filter((_, i) => live(s, i)).length;
  const eqKey = runout ? `${s.dealId}:${s.board.join(',')}:${liveShown.join(',')}` : '';
  const equity = useMemo(() => {
    if (!eqKey) return null;
    const res = equityKnown(liveShown.map((i) => s.holes[i]), s.board, 1400);
    const out: Record<number, number> = {};
    liveShown.forEach((i, k) => { out[i] = res[k]; });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eqKey]);

  const [panel, setPanel] = useState<'none' | 'log'>('none');
  const toggleMute = () => { const v = !muted; setMuted(v); setMute(v); if (!v) unlockAudio(); };
  const sitTarget = (seat: number) => {
    if (seated) return false;
    const x = s.seats[seat];
    if (s.phase === 'lobby') return x.type === 'open';
    if (s.phase === 'finished') return false;
    return (x.type === 'bot' && !x.out) || (x.type === 'open' && s.mode === 'cash');
  };

  const myHand = open ? (s.board.length >= 3 ? handName(bestHand([...hole, ...s.board]).score) : preflopName(hole)) : '';
  const me = seated ? s.seats[my] : null;
  // Elde ortaya konan fişler el bitene kadar hâlâ oyuncunun sayılır.
  const inPot = s.phase === 'betting' || s.phase === 'deal' ? s.committed[my] : 0;
  const profit = me && s.mode === 'cash' ? me.stack + inPot - me.invested : 0;
  const nextLevel = s.mode === 'tournament' ? LEVELS[Math.min(LEVELS.length - 1, s.level + 1)] : null;
  const handsToLevel = s.mode === 'tournament' ? s.levelHands - ((s.handNo - 1) % s.levelHands) : 0;
  const result = s.result;
  const iWonUncontested = seated && s.phase === 'handEnd' && !!result?.uncontested && result.pots[0].winners.includes(my) && !s.shown[my];
  const canPre = seated && s.phase === 'betting' && !myTurn && canAct(s, my);
  const preCall = canPre ? options(s, my).toCall : 0;

  return (
    <div
      className={`bk-table pk-table ${s.phase === 'lobby' ? 'is-lobby' : ''} ${barOpen ? 'bar-open' : ''}`}
      style={{ ['--pk-lift' as string]: `${lift}px` }}
      onPointerDown={() => unlockAudio()}
    >
      <div ref={hostRef} className="bk-stage" />
      <div className="bk-vignette" />

      <header className="bk-top">
        <button type="button" className="bk-iconbtn" onClick={onBack} aria-label="Masalara dön"><ChevronLeft size={18} /> <span>Masalar</span></button>
        <div className="bk-top-mid">
          {s.phase === 'lobby' ? <span className="bk-pill">Masa hazırlanıyor</span> : (
            <>
              <span className="bk-pill pk-blinds">{s.mode === 'cash' ? 'Nakit' : `Seviye ${s.level + 1}`} · <b>{fmt(s.sb)}/{fmt(s.bb)}</b></span>
              {s.mode === 'tournament' && nextLevel && s.phase !== 'finished' && s.level < LEVELS.length - 1 && (
                <span className="bk-pill dim">{handsToLevel} el sonra {fmt(nextLevel[0])}/{fmt(nextLevel[1])}</span>
              )}
              <span className="bk-pill dim">El #{s.handNo}</span>
              {me && s.mode === 'cash' && <span className={`bk-pill ${profit > 0 ? 'pk-up' : profit < 0 ? 'pk-down' : 'dim'}`}>Kâr {profit > 0 ? '+' : ''}{fmt(profit)}</span>}
            </>
          )}
        </div>
        <div className="bk-top-right">
          {s.log.length > 0 && (
            <button type="button" className={`bk-iconbtn ${panel === 'log' ? 'on' : ''}`} onClick={() => setPanel(panel === 'log' ? 'none' : 'log')} aria-label="Son eller"><History size={16} /><span>Son eller</span></button>
          )}
          <button type="button" className="bk-iconbtn" onClick={toggleMute} aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
          <button type="button" className="bk-iconbtn danger" onClick={onLeave} aria-label="Masadan kalk"><LogOut size={16} /><span>Kalk</span></button>
        </div>
      </header>

      {/* Oyuncular */}
      {anchors && s.seats.map((_, seat) => {
        const r = rel(seat);
        if (r === 0 && !seated && s.phase !== 'lobby' && s.seats[seat].type === 'open' && s.mode !== 'cash') return null;
        return (
          <Plate
            key={seat}
            s={s} seat={seat} rel={r} at={anchors.plates[r]} t={t} me={seated && seat === my}
            canSit={sitTarget(seat)} onSit={() => onTakeSeat(seat)} equity={equity?.[seat]} showResult={showResult}
          />
        );
      })}

      {/* Bahis ve pot etiketleri */}
      {anchors && inGame && s.seats.map((_, seat) => s.bets[seat] > 0 && (
        <span key={`b${seat}`} className="pk-betlbl" style={{ left: anchors.bets[rel(seat)]?.x, top: anchors.bets[rel(seat)]?.y }}>{fmt(s.bets[seat])}</span>
      ))}
      {anchors && inGame && s.pot > 0 && s.phase !== 'handEnd' && (
        <span className="pk-potlbl" style={{ left: anchors.pot.x, top: anchors.pot.y }}>
          Pot <b>{fmt(s.pot)}</b>
          {(() => {
            const pots = s.committed.some((c, i) => s.allIn[i] && c > 0) ? sidePots(s) : [];
            return pots.length > 1 ? <small>{pots.slice(1).map((p, i) => <i key={i}>Yan pot {fmt(p)}</i>)}</small> : null;
          })()}
        </span>
      )}

      {/* El sonucu: board'un üstünde */}
      {anchors && showResult && result && (
        <div className="pk-result" style={{ left: anchors.board.x, top: anchors.board.y }}>
          {result.pots.map((p, i) => (
            <div key={i} className="pk-result-row">
              <span>{result.pots.length > 1 ? (i === 0 ? 'Ana pot' : `Yan pot ${i}`) : 'Pot'} · {fmt(p.amount)}</span>
              <b>{p.winners.map((w) => bare(s.seats[w].name)).join(' & ')}</b>
              {p.hand && <em>{p.hand}</em>}
            </div>
          ))}
        </div>
      )}

      {banner && (
        <div key={banner.id} className={`bk-banner pk-banner ${banner.big ? 'big' : ''} ${banner.tone ?? ''}`}>
          <b>{banner.title}</b>
          {banner.sub && <small>{banner.sub}</small>}
        </div>
      )}

      {/* Elimin adı */}
      {open && inGame && !barOpen && <div className="pk-myhand">{myHand}</div>}
      {hint && <div className="bk-hint">{hint}</div>}

      {/* Bahis paneli */}
      {barOpen && <div ref={barRef} className="pk-barwrap"><ActionBar key={`${s.dealId}-${s.street}-${s.currentBet}`} s={s} my={my} t={t} hand={myHand} onMove={move} /></div>}
      {canPre && (
        <div className="pk-pre">
          <label className={preKind === 'checkfold' ? 'on' : ''}><input type="checkbox" checked={preKind === 'checkfold'} onChange={() => togglePre('checkfold')} />{preCall > 0 ? 'Çekil' : 'Pas / Çekil'}</label>
          {preCall === 0 && <label className={preKind === 'check' ? 'on' : ''}><input type="checkbox" checked={preKind === 'check'} onChange={() => togglePre('check')} />Pas</label>}
          <label className={preKind === 'call' ? 'on' : ''}><input type="checkbox" checked={preKind === 'call'} onChange={() => togglePre('call')} />{preCall > 0 ? `Gör ${fmt(Math.min(preCall, s.seats[my].stack))}` : 'Her şeyi gör'}</label>
        </div>
      )}
      {seated && s.phase === 'betting' && !myTurn && !canPre && s.inHand[my] && !s.folded[my] && s.allIn[my] && (
        <div className="bk-turnbar">All-in&apos;sin · kartlar açılıyor</div>
      )}
      {seated && inGame && !s.inHand[my] && !me?.out && (
        <div className="bk-turnbar">Sonraki elde oyundasın</div>
      )}
      {iWonUncontested && (
        <button type="button" className="pk-show" onClick={() => void onAction({ type: 'show' })}>Kartlarımı göster</button>
      )}

      {seated && me?.auto && inGame && (
        <div className="bk-auto">
          <span>Uzaktasın; elin otomatik pas/çekil oynanıyor.</span>
          <button type="button" onClick={() => onAction({ type: 'resume' })}>Oyuna dön</button>
        </div>
      )}
      {seated && me?.out && s.phase !== 'finished' && (
        <div className="bk-watch">
          <b>Elendin</b>
          <span>{me.place}. sırada bitirdin. Turnuvayı izleyebilirsin.</span>
          <button type="button" className="bk-cta small ghost" onClick={onLeave}>Masadan kalk</button>
        </div>
      )}

      {/* İzleyici */}
      {!seated && inGame && (
        <div className="bk-watch">
          <b>İzliyorsun</b>
          {s.seats.some((x) => (x.type === 'bot' && !x.out) || (x.type === 'open' && s.mode === 'cash')) ? (
            <>
              <span>{s.mode === 'cash' && s.seats.some((x) => x.type === 'open') ? 'Bir botun yerine geç ya da boş koltuğa otur:' : 'Bir botun yerine geçip fişleriyle devam edebilirsin:'}</span>
              <div className="bk-watch-btns">
                {s.seats.map((x, i) => (x.type === 'bot' && !x.out ? (
                  <button key={i} type="button" onClick={() => onTakeSeat(i)}>{bare(x.name)} yerine otur · {fmt(x.stack)}</button>
                ) : x.type === 'open' && s.mode === 'cash' ? (
                  <button key={i} type="button" onClick={() => onTakeSeat(i)}>Boş koltuk · {fmt(s.buyIn)} fiş</button>
                ) : null))}
              </div>
            </>
          ) : <span>Masa dolu. Bir koltuk boşalınca oturabilirsin.</span>}
        </div>
      )}

      {/* Son eller */}
      {panel === 'log' && (
        <div className="bk-pop pk-log" onClick={() => setPanel('none')}>
          <h4>Son eller</h4>
          <ul>
            {[...s.log].reverse().slice(0, 10).map((l) => (
              <li key={l.hand}>
                <span className="pk-log-no">#{l.hand}</span>
                <span className="pk-log-who"><b>{l.winners.map((w) => bare(s.seats[w]?.name ?? '?')).join(' & ')}</b> {fmt(l.amount)}{l.name ? ` · ${l.name}` : ''}</span>
                <span className="pk-log-board">{l.board.map((c) => <MiniCard key={c} c={c} />)}</span>
                {seated && l.net[my] !== 0 && <em className={l.net[my] > 0 ? 'pos' : 'neg'}>{l.net[my] > 0 ? '+' : ''}{fmt(l.net[my])}</em>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Turnuva sonu */}
      {s.phase === 'finished' && (
        <div className="bk-modal-wrap">
          <div className="bk-modal result made">
            <div className="bk-result-head">
              <span className="bk-result-tag">{s.mode === 'tournament' ? 'TURNUVA BİTTİ' : 'MASA KAPANDI'}</span>
              <h3>{(() => { const c = s.seats.find((x) => x.place === 1); return c ? `${bare(c.name)} şampiyon` : 'Oyun bitti'; })()}</h3>
              {seated && <p>{me?.place === 1 ? 'Tebrikler, bütün fişler senin!' : me?.place ? `${me.place}. sırada bitirdin.` : ''}</p>}
            </div>
            <ol className="bk-rank">
              {s.seats.map((x, i) => ({ x, i })).filter(({ x }) => x.place).sort((a, b) => (a.x.place ?? 99) - (b.x.place ?? 99)).map(({ x, i }) => (
                <li key={i} className={x.place === 1 ? 'win' : ''}>
                  <span>{x.place}</span><b>{bare(x.name)}</b><em>{x.place === 1 ? fmt(x.stack) : ''}</em>
                </li>
              ))}
            </ol>
            <div className="bk-actions">
              {seated && <button type="button" className="bk-cta" onClick={() => void onAction({ type: 'rematch' })}>Yeni turnuva</button>}
              <button type="button" className="bk-cta ghost" onClick={onLeave}>Masadan kalk</button>
            </div>
          </div>
        </div>
      )}

      {lobby}
      {pending && myTurn && <div className="pk-wait" aria-hidden />}
      <span className="pk-sr" aria-live="polite">{s.lastText}</span>
    </div>
  );
}

/** Yan potların tutarları (tur içindeki bahisler hariç, toplanmış fişlerden). */
function sidePots(s: PokerState): number[] {
  const committed = s.committed.map((c, i) => c - s.bets[i]);
  const levels = [...new Set(committed.filter((c) => c > 0))].sort((a, b) => a - b);
  const out: number[] = [];
  let prev = 0;
  let lastKey = '';
  for (const L of levels) {
    let amount = 0;
    for (const c of committed) amount += Math.min(c, L) - Math.min(c, prev);
    const elig = s.seats.map((_, i) => i).filter((i) => live(s, i) && committed[i] >= L).join(',');
    prev = L;
    if (!elig) { if (out.length) out[out.length - 1] += amount; continue; }
    if (elig === lastKey) out[out.length - 1] += amount; else { out.push(amount); lastKey = elig; }
  }
  return out;
}
