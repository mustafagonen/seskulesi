import { applyAction, dealHand, waitingTable } from '../src/lib/games/okeyplus/engine';
import { playBotTurn } from '../src/lib/games/okeyplus/bot';
import { isValidRun } from '../src/lib/games/okeyplus/melds';
import { buildDeck, okeyFace, tileValue, type Tile } from '../src/lib/games/okeyplus/tiles';
import type { OkeyPlusState } from '../src/lib/games/okeyplus/types';

const GAMES = 400;
const fails: string[] = [];

function tileCount(state: OkeyPlusState) {
  return state.hands.reduce((n, hand) => n + hand.length, 0)
    + state.pile.length
    + state.discard.length
    + (state.indicator ? 1 : 0)
    + state.table.reduce((n, row) => n + row.reduce((m, meld) => m + meld.tiles.length, 0), 0);
}

function idsOf(state: OkeyPlusState) {
  const ids: string[] = [];
  for (const hand of state.hands) ids.push(...hand.map((t) => t.id));
  ids.push(...state.pile.map((t) => t.id));
  ids.push(...state.discard.map((t) => t.id));
  if (state.indicator) ids.push(state.indicator.id);
  for (const row of state.table) for (const meld of row) ids.push(...meld.tiles.map((t) => t.id));
  return ids;
}

function check(state: OkeyPlusState, where: string) {
  const ids = idsOf(state);
  if (tileCount(state) !== 106) fails.push(`${where}: taş ${tileCount(state)}`);
  if (new Set(ids).size !== ids.length) fails.push(`${where}: çift id`);
}

function face(color: Tile['color'], n: number, id: string): Tile {
  return { id, fake: false, color, n };
}

const indicator = face('yellow', 5, 'ind');
const bad = [face('red', 13, 'a'), face('red', 1, 'b'), face('red', 2, 'c')];
const good = [face('red', 12, 'd'), face('red', 13, 'e'), face('red', 1, 'f')];
if (isValidRun(bad, indicator)) fails.push('13-1-2 kabul edildi');
if (isValidRun(good, indicator)) fails.push('12-13-1 kabul edildi');

const okey = okeyFace(face('blue', 7, 'g'));
if (tileValue({ id: 'j', fake: true, color: 'yellow', n: 0 }, okey) !== 8) fails.push('sahte okey puanı');
if (tileValue(face('blue', 8, 'r'), okey) !== 8) fails.push('okey puanı 25 kaldı');

let finished = 0;
let hands = 0;
for (let game = 0; game < GAMES; game++) {
  let state = waitingTable(`p${game}`, 'Oyuncu');
  state = applyAction(state, { type: 'begin', fillBots: true }, `p${game}`);
  state = { ...state, seats: state.seats.map((seat) => (seat.type === 'human' ? { ...seat, type: 'bot' } : seat)) };
  const starter = state.turn;
  const lengths = state.hands.map((hand) => hand.length);
  if (lengths[starter] !== 22 || lengths.filter((_, i) => i !== starter).some((n) => n !== 21)) {
    fails.push(`oyun ${game} dağıtım ${lengths.join(',')} başlayan ${starter}`);
  }
  if (state.pile.length !== 20 || state.discard.length !== 0 || !state.indicator) {
    fails.push(`oyun ${game} yer ${state.pile.length} atık ${state.discard.length}`);
  }
  check(state, `açılış ${game}`);

  let guard = 0;
  while (state.phase === 'playing' && guard < 2500) {
    guard++;
    const before = state.version;
    const seat = state.turn;
    state = playBotTurn(state);
    if (state.phase === 'playing' && state.version === before) {
      fails.push(`oyun ${game} el ${state.handNo} sıkıştı sıra ${seat}`);
      break;
    }
    check(state, `oyun ${game} el ${state.handNo}`);
    if (fails.length > 12) break;
  }
  if (fails.length > 12) break;
  if (state.phase !== 'finished' && guard >= 2500) fails.push(`oyun ${game} bitmedi`);
  if (state.phase === 'finished') {
    finished++;
    hands += state.handNo;
  }
}

const low = dealHand(waitingTable('x', 'X'));
try {
  const tiny = low.hands[low.turn].slice(0, 3);
  applyAction(low, { type: 'open', groups: [tiny] }, low.seats[low.turn].userId);
  fails.push('101 altı açılış kabul edildi');
} catch { /* 101 puan şart */ }

console.log(JSON.stringify({ games: GAMES, finished, hands, fails: fails.slice(0, 15), failCount: fails.length }, null, 2));
if (fails.length) process.exit(1);
