import { applyAction, emptyLobby, islekTile } from '../src/lib/games/kule101/engine';
import type { Tile } from '../src/lib/games/kule101/tiles';
import type { OpenMode } from '../src/lib/games/kule101/types';

const tile = (id: string, color: Tile['color'], n: number): Tile => ({ id, color, n, fake: false });
const seats = [0, 1, 2, 3].map((seat) => ({
  seat, type: 'human' as const, userId: `u${seat}`, name: `P${seat}`,
}));

function base() {
  return {
    ...emptyLobby('u0', seats),
    phase: 'playing' as const,
    indicator: tile('ind', 'yellow', 5),
    turn: 0,
    mustDiscard: true,
    pile: [tile('p1', 'red', 11), tile('p2', 'blue', 12)],
    opened: [true, true, false, true],
    openMode: ['series', 'pairs', null, 'series'] as OpenMode[],
    hands: [
      [tile('b3', 'blue', 3), tile('ok', 'yellow', 6), tile('r1', 'red', 1), tile('r2', 'red', 2)],
      [tile('b9', 'blue', 9), tile('ok2', 'yellow', 6)],
      [tile('k1', 'black', 1)],
      [tile('y1', 'yellow', 1)],
    ],
    table: [[
      { id: 'm0', type: 'run' as const, tiles: [tile('b4', 'blue', 4), tile('b5', 'blue', 5), tile('b6', 'blue', 6)] },
    ], [], [], []],
  };
}

const live = base();
if (!islekTile(live, live.hands[0][0])) throw new Error('mavi 3 işlek olmalı');
if (islekTile(live, live.hands[0][1])) throw new Error('okey işlek sayılmamalı');

const islek = applyAction(live, { type: 'discard', tileId: 'b3' }, 'u0');
if (islek.penalties[0] !== 101) throw new Error(`işlek ceza ${islek.penalties[0]}`);

const okey = applyAction(live, { type: 'discard', tileId: 'ok' }, 'u0');
if (okey.penalties[0] !== 101) throw new Error(`okey ceza ${okey.penalties[0]}`);
if (okey.phase !== 'playing') throw new Error('okey atınca el bitmemeli');

const fin = {
  ...live,
  hands: [
    [tile('ok', 'yellow', 6)],
    [tile('b9', 'blue', 9), tile('ok2', 'yellow', 6)],
    [tile('k1', 'black', 1)],
    [tile('y1', 'yellow', 1)],
  ],
  penalties: [101, 0, 202, 0],
  freshOpen: [false, false, false, false],
};
const done = applyAction(fin, { type: 'discard', tileId: 'ok' }, 'u0');
if (done.result?.mult !== 2) throw new Error(`kat ${done.result?.mult}`);
if (done.result?.add[0] !== -101) throw new Error(`bitiren ${done.result?.add[0]}`);
// Çiftle açmış kaybeden: (9 × 2 okey katı × 2 çift cezası) + elde kalan okey 101
if (done.result?.add[1] !== 137) throw new Error(`çiftle açan ${done.result?.add[1]}`);
if (done.result?.add[2] !== 606) throw new Error(`açmayan ${done.result?.add[2]}`);
if (done.result?.add[3] !== 2) throw new Error(`açan ${done.result?.add[3]}`);
if (done.sheet.length !== 1) throw new Error('yazboz satırı yok');

const elden = applyAction({
  ...fin,
  opened: [true, false, false, false],
  openMode: ['series', null, null, null],
  hands: [[tile('ok', 'yellow', 6)], [tile('b9', 'blue', 9)], [tile('k1', 'black', 1)], [tile('y1', 'yellow', 1)]],
  penalties: [0, 0, 0, 0],
  freshOpen: [true, false, false, false],
}, { type: 'discard', tileId: 'ok' }, 'u0');
if (elden.result?.mult !== 4 || elden.result.add[0] !== -404) throw new Error(`elden ${elden.result?.mult} ${elden.result?.add[0]}`);
if (elden.result?.add[1] !== 808) throw new Error(`elden açmayan ${elden.result?.add[1]}`);

const both = applyAction({
  ...fin,
  opened: [true, false, false, false],
  openMode: ['pairs', null, null, null],
  hands: [[tile('ok', 'yellow', 6)], [tile('b9', 'blue', 9)], [tile('k1', 'black', 1)], [tile('y1', 'yellow', 1)]],
  penalties: [0, 0, 0, 0],
  freshOpen: [false, false, false, false],
}, { type: 'discard', tileId: 'ok' }, 'u0');
if (both.result?.mult !== 4 || both.result.add[0] !== -404) throw new Error(`çift+okey ${both.result?.mult} ${both.result?.add[0]}`);

/* ── Açtığı turda da işleme yapılabilir ── */
const fresh = { ...live, freshOpen: [true, false, false, false] };
const sameTurn = applyAction(fresh, { type: 'attach', meldOwner: 0, meldId: 'm0', tileId: 'b3' }, 'u0');
if (sameTurn.table[0][0].tiles.length !== 4) throw new Error('açtığı turda işlenemedi');

/* ── Çiftle açan seri açamaz, seriyle açan çift açamaz ── */
const pairSeat = {
  ...live,
  turn: 1,
  hands: [live.hands[0], [tile('r7', 'red', 7), tile('r8', 'red', 8), tile('r9', 'red', 9), tile('k4', 'black', 4), tile('k4b', 'black', 4), tile('x', 'blue', 1)], [], []],
};
try {
  applyAction(pairSeat, { type: 'meld', groups: [[tile('r7', 'red', 7), tile('r8', 'red', 8), tile('r9', 'red', 9)]] }, 'u1');
  throw new Error('çiftle açan seri açtı');
} catch (e) {
  if (!(e instanceof Error) || !/yalnızca çift/.test(e.message)) throw e;
}
const pairOk = applyAction(pairSeat, { type: 'meld', groups: [[tile('k4', 'black', 4), tile('k4b', 'black', 4)]] }, 'u1');
if (pairOk.table[1].length !== 1 || pairOk.table[1][0].type !== 'pair') throw new Error('çift eklenemedi');
try {
  applyAction(live, { type: 'meld', groups: [[tile('r1', 'red', 1), tile('r2', 'red', 2)]] }, 'u0');
  throw new Error('seriyle açan çift açtı');
} catch (e) {
  if (!(e instanceof Error) || !/çift açamaz|Geçersiz/.test(e.message)) throw e;
}

/* ── Yer bitince son atışla el kapanır ── */
const dry = applyAction({ ...live, pile: [] }, { type: 'discard', tileId: 'r1' }, 'u0');
if (dry.phase !== 'finished' || dry.result?.winner !== null) throw new Error('yer bitince el kapanmadı');

console.log('puanlar tamam');
