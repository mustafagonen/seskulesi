import { applyAction, waitingTable } from '../src/lib/games/okeyplus/engine';
import { playBotTurn } from '../src/lib/games/okeyplus/bot';
import type { OkeyPlusState } from '../src/lib/games/okeyplus/types';

function count(state: OkeyPlusState) {
  return state.hands.reduce((n, hand) => n + hand.length, 0)
    + state.pile.length + state.discard.length + (state.indicator ? 1 : 0)
    + state.table.reduce((n, row) => n + row.reduce((m, meld) => m + meld.tiles.length, 0), 0);
}

let bad = 0;
for (let game = 0; game < 80; game++) {
  let state = applyAction(waitingTable(`m${game}`, 'Oyuncu'), { type: 'begin', fillBots: true }, `m${game}`);
  state = { ...state, seats: state.seats.map((seat) => (seat.type === 'human' ? { ...seat, type: 'bot' } : seat)) };
  let guard = 0;
  while (state.handNo < 11 && guard < 8000) {
    guard++;
    if (count(state) !== 106) { bad++; break; }
    if (state.phase === 'playing') {
      const before = state.version;
      state = playBotTurn(state);
      if (state.version === before) { bad++; break; }
    } else {
      state = applyAction(state, { type: 'nextHand' }, state.seats[0].userId);
      if (state.hands[state.turn].length !== 22 || state.pile.length !== 20 || state.phase !== 'playing') { bad++; break; }
    }
  }
  if (state.handNo < 11 || count(state) !== 106) bad++;
}
console.log(JSON.stringify({ matches: 80, bad }));
if (bad) process.exit(1);
