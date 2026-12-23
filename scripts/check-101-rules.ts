/** 101 kural kontrolleri: açma, işleme, okey, alınan taş, ceza, süre ve koltuk durumları. */
import {
  applyAction,
  AUTO_TURN_MS,
  canTakeDiscard,
  emptyLobby,
  findAttach,
  HUMAN_TURN_MS,
} from '../src/lib/games/kule101/engine';
import { tick } from '../src/lib/games/kule101/bot';
import { isValidRun, isValidSet, meldPoints, solveHand } from '../src/lib/games/kule101/melds';
import type { Tile } from '../src/lib/games/kule101/tiles';
import type { Kule101State, OpenMode } from '../src/lib/games/kule101/types';

let clock = 1_700_000_000_000;
Date.now = () => clock;

const t = (id: string, color: Tile['color'], n: number): Tile => ({ id, color, n, fake: false });
const fake = (id: string): Tile => ({ id, color: 'yellow', n: 0, fake: true });
const IND = t('ind', 'yellow', 5); // okey: sarı 6
const OK = (id: string) => t(id, 'yellow', 6);
const seats = [0, 1, 2, 3].map((seat) => ({ seat, type: 'human' as const, userId: `u${seat}`, name: `P${seat}` }));

let failed = 0;
function expect(cond: boolean, msg: string) {
  if (!cond) {
    failed++;
    console.error('HATA:', msg);
  }
}
function throws(fn: () => unknown, re: RegExp, msg: string) {
  try {
    fn();
    expect(false, `${msg} (hata bekleniyordu)`);
  } catch (e) {
    expect(e instanceof Error && re.test(e.message), `${msg}: ${(e as Error).message}`);
  }
}

function table(over: Partial<Kule101State> = {}): Kule101State {
  return {
    ...emptyLobby('u0', seats),
    phase: 'playing',
    indicator: IND,
    turn: 0,
    mustDiscard: true,
    turnDeadline: clock + HUMAN_TURN_MS,
    pile: [t('p1', 'red', 11), t('p2', 'blue', 12), t('p3', 'black', 2)],
    hands: [[], [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]],
    opened: [false, false, false, false],
    openMode: [null, null, null, null] as OpenMode[],
    ...over,
  };
}

/* ── Per kuralları ── */
expect(isValidRun([t('a', 'red', 11), t('b', 'red', 12), t('c', 'red', 13)], IND), '11-12-13 seri');
expect(!isValidRun([t('a', 'red', 12), t('b', 'red', 13), t('c', 'red', 1)], IND), '12-13-1 seri değil');
expect(!isValidRun([t('a', 'red', 13), t('b', 'red', 1), t('c', 'red', 2)], IND), '13-1-2 seri değil');
expect(!isValidRun([t('a', 'red', 4), t('b', 'blue', 5), t('c', 'red', 6)], IND), 'renk karışık seri değil');
expect(isValidRun([t('a', 'red', 4), OK('o'), t('c', 'red', 6)], IND), 'okey boşluğu doldurur');
expect(isValidRun([t('a', 'yellow', 5), fake('f'), t('c', 'yellow', 7)], IND), 'sahte okey sarı 6 yerine geçer');
expect(!isValidRun([t('a', 'red', 5), fake('f'), t('c', 'red', 7)], IND), 'sahte okey joker değildir');
expect(isValidSet([t('a', 'red', 7), t('b', 'blue', 7), OK('o')], IND), 'okeyli küt');
expect(!isValidSet([t('a', 'red', 7), t('b', 'red', 7), t('c', 'blue', 7)], IND), 'aynı renk iki kez küt değil');
expect(!isValidSet([t('a', 'red', 7), t('b', 'blue', 7), t('c', 'black', 7), t('d', 'yellow', 7), OK('o')], IND), '5 taşlı küt yok');
expect(meldPoints([t('a', 'red', 12), t('b', 'red', 13), OK('o')], IND) === 36, 'okey 11 sayılır (11-12-13)');
expect(meldPoints([t('a', 'red', 7), t('b', 'blue', 7), OK('o')], IND) === 21, 'okeyli küt 21');

/* ── El açma ── */
const opener = [
  t('r10', 'red', 10), t('r11', 'red', 11), t('r12', 'red', 12), t('r13', 'red', 13), // 46
  t('b13', 'blue', 13), t('k13', 'black', 13), t('y13', 'yellow', 13), // 39
  t('b5', 'blue', 5), t('b6', 'blue', 6), t('b7', 'blue', 7), // 18 → 103
  t('k2', 'black', 2), t('y9', 'yellow', 9),
];
const runs = [opener.slice(0, 4), opener.slice(4, 7), opener.slice(7, 10)];
const base = table({ hands: [opener, [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]] });
throws(() => applyAction(base, { type: 'open', groups: runs.slice(0, 2) }, 'u0'), /101/, '85 puanla açılmaz');
const opened = applyAction(base, { type: 'open', groups: runs }, 'u0');
expect(opened.opened[0] && opened.openPoints[0] === 103, 'açılış 103');
throws(() => applyAction(base, { type: 'open', groups: [...runs, [opener[10], opener[11]]] }, 'u0'), /karışık/, 'çift ve seri karışık açılmaz');
throws(() => applyAction({ ...base, mustDiscard: false }, { type: 'open', groups: runs }, 'u0'), /çek/, 'çekmeden açılmaz');
throws(() => applyAction(base, { type: 'open', groups: runs }, 'u1'), /Sıra/, 'sırası olmayan açamaz');

// Açtığı turda işleme: kırmızı 9 seriye eklenir
const withNine = table({ hands: [[...opener, t('r9', 'red', 9)], [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]] });
const o2 = applyAction(withNine, { type: 'open', groups: runs }, 'u0');
const runMeld = o2.table[0].find((m) => m.tiles.some((x) => x.id === 'r10'))!;
const att = applyAction(o2, { type: 'attach', meldOwner: 0, meldId: runMeld.id, tileId: 'r9' }, 'u0');
expect(att.table[0].find((m) => m.id === runMeld.id)!.tiles.length === 5, 'açtığı turda işledi');

// Çift açma: 5 çift
const pairsHand = [
  t('a1', 'red', 3), t('a2', 'red', 3), t('b1', 'blue', 9), t('b2', 'blue', 9), t('c1', 'black', 1), t('c2', 'black', 1),
  t('d1', 'yellow', 12), t('d2', 'yellow', 12), t('e1', 'red', 7), OK('ok1'), t('z', 'blue', 2), t('z2', 'black', 8),
];
const pairGroups = [[pairsHand[0], pairsHand[1]], [pairsHand[2], pairsHand[3]], [pairsHand[4], pairsHand[5]], [pairsHand[6], pairsHand[7]], [pairsHand[8], pairsHand[9]]];
const pairBase = table({ hands: [pairsHand, [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]] });
throws(() => applyAction(pairBase, { type: 'open', groups: pairGroups.slice(0, 4) }, 'u0'), /5 çift/, '4 çiftle açılmaz');
const pairOpen = applyAction(pairBase, { type: 'open', groups: pairGroups }, 'u0');
expect(pairOpen.openMode[0] === 'pairs' && pairOpen.table[0].every((m) => m.type === 'pair'), 'çiftle açıldı');
throws(() => applyAction(pairOpen, { type: 'attach', meldOwner: 0, meldId: pairOpen.table[0][0].id, tileId: 'z' }, 'u0'), /Çift|işlemez/, 'çifte işlenmez');

/* ── Yerden alınan taş ── */
const discardTop = t('r9', 'red', 9);
const takeBase = table({
  mustDiscard: false,
  hands: [opener, [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]],
  discard: [discardTop],
  discardBy: [1],
});
const took = applyAction(takeBase, { type: 'takeDiscard' }, 'u0');
throws(() => applyAction(took, { type: 'open', groups: runs }, 'u0'), /Aldığın taşı/, 'alınan taş açılışa katılmalı');
throws(() => applyAction(took, { type: 'discard', tileId: 'k2' }, 'u0'), /geri bırak/, 'açmadan başka taş atılamaz');
const deadlineBefore = took.turnDeadline;
clock += 10_000;
const back = applyAction(took, { type: 'returnDiscard' }, 'u0');
expect(back.penalties[0] === 101 && back.discard.length === 1 && !back.mustDiscard, 'açamadı: geri bıraktı +101');
expect(back.turnDeadline === deadlineBefore, 'geri bırakmak süreyi uzatmaz');
const withRun9 = [[discardTop, ...runs[0]], runs[1], runs[2]];
const openTaken = applyAction(took, { type: 'open', groups: withRun9 }, 'u0');
expect(openTaken.opened[0] && openTaken.openPoints[0] === 112, 'alınan taşla açtı');

// Açmış oyuncu: alınan taşı kullanmadan atamaz, geri bırakabilir
const openedTake = { ...opened, mustDiscard: false, turn: 0, discard: [t('r9', 'red', 9)], discardBy: [1] };
expect(canTakeDiscard(openedTake, 0), 'işlenecek taş alınabilir');
const took2 = applyAction(openedTake, { type: 'takeDiscard' }, 'u0');
throws(() => applyAction(took2, { type: 'discard', tileId: 'r9' }, 'u0'), /işlemelisin/, 'alınan taş kullanılmadan atılmaz');
const used = applyAction(took2, { type: 'attach', meldOwner: 0, meldId: opened.table[0][0].id, tileId: 'r9' }, 'u0');
expect(!!applyAction(used, { type: 'discard', tileId: 'k2' }, 'u0'), 'işledikten sonra atılır');
const back2 = applyAction(took2, { type: 'returnDiscard' }, 'u0');
expect(back2.penalties[0] === 0, 'açmışken geri bırakmak cezasız');

/* ── Okey değiştirme ── */
const swapTable = table({
  opened: [true, true, false, false],
  openMode: ['series', 'series', null, null] as OpenMode[],
  hands: [[t('r5', 'red', 5), t('k1', 'black', 1), t('k9', 'black', 9)], [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]],
  table: [[], [{ id: 'm1', type: 'run', tiles: [t('r4', 'red', 4), OK('ok'), t('r6', 'red', 6)] }], [], []],
});
const swapped = applyAction(swapTable, { type: 'swap', meldOwner: 1, meldId: 'm1', tileId: 'r5' }, 'u0');
expect(swapped.hands[0].some((x) => x.id === 'ok') && swapped.table[1][0].tiles.some((x) => x.id === 'r5'), 'okey alındı');
expect(canTakeDiscard({ ...swapTable, mustDiscard: false, hands: [[t('k1', 'black', 1), t('k9', 'black', 9)], ...swapTable.hands.slice(1)], discard: [t('r5', 'red', 5)], discardBy: [1] }, 0), 'okeyin yerine geçen taş alınabilir');
// Okey kendiliğinden işlenmez
const wildHand = table({
  opened: [true, true, false, false],
  openMode: ['series', 'series', null, null] as OpenMode[],
  hands: [[OK('ok9'), t('k1', 'black', 1), t('k9', 'black', 9)], [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]],
  table: [[], [{ id: 'm1', type: 'run', tiles: [t('r4', 'red', 4), t('r5', 'red', 5), t('r6', 'red', 6)] }], [], []],
});
expect(findAttach(wildHand, 0) === null, 'okey otomatik işlenmez');

/* ── Cezalar ── */
const islek = applyAction(wildHand, { type: 'discard', tileId: 'ok9' }, 'u0');
expect(islek.penalties[0] === 101, 'okey atma cezası');

/* ── Elde kalan puanlar ── */
const fin = table({
  opened: [true, true, false, true],
  openMode: ['series', 'series', null, 'series'] as OpenMode[],
  hands: [[t('k1', 'black', 1)], [t('a', 'red', 9), OK('okx')], [t('b', 'red', 2)], [fake('f')]],
  table: [[{ id: 'm', type: 'run', tiles: [t('r1', 'red', 1), t('r2', 'red', 2), t('r3', 'red', 3)] }], [], [], []],
});
const done = applyAction(fin, { type: 'discard', tileId: 'k1' }, 'u0');
expect(done.result?.add.join(',') === '-101,110,202,6', `puanlar ${done.result?.add.join(',')}`);

/* ── Süre: otomatik oyuncu kontrolü geri alır ── */
const autoSeat = table({
  mustDiscard: false,
  seats: seats.map((s, i) => (i === 0 ? { ...s, auto: true } : s)),
  missed: [2, 0, 0, 0],
  turnDeadline: clock + AUTO_TURN_MS,
  hands: [opener, [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]],
});
const reclaimed = applyAction(autoSeat, { type: 'drawPile' }, 'u0');
expect(!reclaimed.seats[0].auto && reclaimed.missed[0] === 0, 'kontrol geri alındı');
expect(reclaimed.turnDeadline >= clock + HUMAN_TURN_MS, 'kontrolü alan oyuncuya tam süre');

// Süre dolunca insan için çekip atılır, sıra geçer
const late = table({ mustDiscard: false, hands: [opener, [t('x1', 'black', 1)], [t('x2', 'black', 3)], [t('x3', 'black', 4)]] });
const timed = tick(late, late.turnDeadline + 1);
expect(timed.turn !== 0 && timed.missed[0] === 1, 'süre doldu, sıra geçti');

/* ── Koltuk: bot yerine oturma sayaçları sıfırlar ── */
const botSeats = seats.map((s, i) => (i === 2 ? { seat: 2, type: 'bot' as const, userId: 'bot_2', name: 'Bot' } : s));
const sat = applyAction(table({ seats: botSeats, missed: [0, 0, 2, 0], turn: 2 }), { type: 'sit', name: 'Yeni', seat: 2 }, 'u9');
expect(sat.seats[2].userId === 'u9' && sat.missed[2] === 0, 'oturan oyuncunun sayaçları sıfır');

/* ── Çözücü: alınan taş zorunlu ── */
const forced = solveHand(opener, IND, opener[11]);
expect(!forced || forced.groups.some((g) => g.some((x) => x.id === opener[11].id)), 'zorunlu taş perde');

if (failed) {
  console.error(`${failed} kural hatası`);
  process.exit(1);
}
console.log('kurallar tamam');
