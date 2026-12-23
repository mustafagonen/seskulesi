/**
 * 101 stres testi: botlar + rastgele hamle yapan "insan" oyuncularla çok sayıda tam maç.
 * Hamleler sunucunun kullandığı yoldan (applyAction / tick / settle) geçer, kayıt her adımda
 * toGameDoc → fromGameDoc ile gidip gelir. Her adımda değişmezler kontrol edilir.
 *
 *   node --experimental-strip-types --import <register.mjs> scripts/sim-101-stress.ts [maç] [tohum]
 */
import {
  applyAction,
  autoMeldGroups,
  autoOpenGroups,
  canTakeDiscard,
  heldTakenTile,
  findAttach,
  findSwap,
  HUMAN_TURN_MS,
  matchOver,
  publicView,
  seatOf,
  waitingTable,
} from '../src/lib/games/kule101/engine';
import { settle, tick } from '../src/lib/games/kule101/bot';
import { canOpen, isValidMeld, isValidPair } from '../src/lib/games/kule101/melds';
import { fromGameDoc, toGameDoc } from '../src/lib/games/kule101/persist';
import type { Tile } from '../src/lib/games/kule101/tiles';
import type { Kule101Action, Kule101State } from '../src/lib/games/kule101/types';

const MATCHES = Number(process.argv[2] ?? 120);
let seed = Number(process.argv[3] ?? 12345);
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];

// Sanal saat: motor süreleri Date.now() ile yazar.
let clock = 1_700_000_000_000;
Date.now = () => clock;

const fails: string[] = [];
const stats = {
  matches: 0, hands: 0, steps: 0, humanMoves: 0, rejected: 0, timeouts: 0, sits: 0, leaves: 0,
  opens: 0, pairOpens: 0, winners: 0, draws: 0, okeyOut: 0, elden: 0, fines: 0, endMatch: 0, resets: 0,
};

function fail(msg: string) {
  if (fails.length < 40) fails.push(msg);
}

function allIds(s: Kule101State) {
  const ids: string[] = [];
  for (const h of s.hands) ids.push(...h.map((t) => t.id));
  ids.push(...s.pile.map((t) => t.id), ...s.discard.map((t) => t.id));
  if (s.indicator) ids.push(s.indicator.id);
  for (const row of s.table) for (const m of row) ids.push(...m.tiles.map((t) => t.id));
  return ids;
}

function check(s: Kule101State, where: string, prev?: Kule101State) {
  if (s.phase === 'lobby') return;
  const ids = allIds(s);
  if (ids.length !== 106) fail(`${where}: taş sayısı ${ids.length}`);
  if (new Set(ids).size !== ids.length) fail(`${where}: aynı taş iki yerde`);
  if (s.discardBy.length !== s.discard.length) fail(`${where}: discardBy ${s.discardBy.length} != discard ${s.discard.length}`);
  if (prev && s.version <= prev.version && s !== prev) fail(`${where}: sürüm ilerlemedi`);
  const sums = [0, 1, 2, 3].map((i) => s.sheet.reduce((n, row) => n + row[i], 0));
  if (sums.some((n, i) => n !== s.totals[i])) fail(`${where}: yazboz toplamı ${sums} != ${s.totals}`);
  for (let seat = 0; seat < 4; seat++) {
    if (!s.opened[seat] && s.table[seat].length) fail(`${where}: açmamış ${seat} masada per var`);
    if (s.opened[seat] && !s.openMode[seat]) fail(`${where}: açan ${seat} modu yok`);
    for (const m of s.table[seat]) {
      if (!s.indicator) continue;
      const ok = m.type === 'pair' ? isValidPair(m.tiles, s.indicator) : isValidMeld(m.tiles, s.indicator, m.type);
      if (!ok) fail(`${where}: geçersiz per ${m.type} ${m.tiles.map((t) => t.id).join(',')}`);
      if (m.type === 'pair' && s.openMode[seat] !== 'pairs') fail(`${where}: seri açanın masasında çift`);
      if (m.type !== 'pair' && s.openMode[seat] === 'pairs') fail(`${where}: çift açanın masasında seri`);
    }
  }
  if (s.phase === 'playing') {
    if (!s.indicator) fail(`${where}: gösterge yok`);
    if (!s.turnDeadline) fail(`${where}: süre yok`);
    const seat = s.seats[s.turn];
    if (!seat || seat.type === 'open') fail(`${where}: sıra boş koltukta`);
    const hand = s.hands[s.turn];
    const others = s.hands.filter((_, i) => i !== s.turn);
    if (others.some((h) => h.length === 0)) fail(`${where}: sırası olmayan oyuncunun eli boş`);
    if (hand.length === 0) fail(`${where}: sıradakinin eli boş`);
    if (s.drewFromDiscard && !s.mustDiscard) fail(`${where}: drewFromDiscard ama mustDiscard değil`);
  }
  if (s.phase === 'finished' && !s.result && s.handNo < (s.handLimit || 11)) fail(`${where}: sonuç yok`);
  // Kayıt gidip gelmeli; herkese açık görünüm el sızdırmamalı.
  const back = fromGameDoc(toGameDoc(s, 'okeyplus') as unknown as Record<string, unknown>, 'okeyplus');
  if (!back || JSON.stringify(back) !== JSON.stringify(s)) fail(`${where}: kayıt gidip gelmedi`);
  const pub = publicView(s, 'nobody');
  if (pub.hands.some((h) => h.some((t) => t.n > 0 || t.fake))) fail(`${where}: açık görünümde el görünüyor`);
}

function roundTrip(s: Kule101State) {
  return fromGameDoc(toGameDoc(s, 'okeyplus') as unknown as Record<string, unknown>, 'okeyplus')!;
}

/** Sunucunun yaptığı gibi: istemci taş kimlikleri yollar, sunucu elden çözer. */
function viaIds(s: Kule101State, userId: string, groups: Tile[][]): Tile[][] {
  const seat = seatOf(s, userId);
  const byId = new Map(s.hands[seat].map((t) => [t.id, t]));
  return groups.map((g) => g.map((t) => {
    const tile = byId.get(t.id);
    if (!tile) throw new Error('Taş elinde değil.');
    return tile;
  }));
}

/** Bir hamle dene: hata fırlatırsa durum değişmemeli. */
function attempt(s: Kule101State, action: Kule101Action, userId: string): Kule101State | null {
  const before = JSON.stringify(s);
  try {
    return applyAction(s, action, userId);
  } catch {
    if (JSON.stringify(s) !== before) fail(`hata veren hamle durumu bozdu: ${action.type}`);
    stats.rejected++;
    return null;
  }
}

/** Sıradaki oyuncunun en az bir yasal hamlesi var mı? */
function hasLegalMove(s: Kule101State): boolean {
  const uid = s.seats[s.turn].userId;
  if (!s.mustDiscard) {
    if (s.pile.length) return true;
    return !!attempt(s, { type: 'drawPile' }, uid);
  }
  for (const t of s.hands[s.turn]) {
    if (attempt(s, { type: 'discard', tileId: t.id }, uid)) return true;
  }
  return !!attempt(s, { type: 'returnDiscard' }, uid);
}

/** Rastgele "insan" hamlesi: çoğu mantıklı, bir kısmı bilerek geçersiz. */
function humanMove(s: Kule101State): Kule101State | null {
  const seat = s.turn;
  const uid = s.seats[seat].userId;
  const hand = s.hands[seat];
  const r = rand();
  const options: Kule101Action[] = [];
  if (!s.mustDiscard) {
    options.push({ type: 'drawPile' });
    const useful = s.discard.length > 0 && canTakeDiscard(s, seat);
    if (s.discard.length && (rand() < 0.25 || useful)) options.push({ type: 'takeDiscard' });
    // "AL" ile işaretlenen taş gerçekten kullanılabilmeli.
    if (useful && s.indicator) {
      const took = attempt(s, { type: 'takeDiscard' }, uid);
      if (!took) fail('işe yarar denen taş alınamadı');
      else if (!s.opened[seat]) {
        const top = took.hands[seat].find((x) => x.id === took.lastDrawnId)!;
        const ok = (['series', 'pairs'] as const).some((mode) => {
          const p = autoOpenGroups(took, seat, mode);
          return canOpen(p.groups, s.indicator!, mode) && p.groups.some((g) => g.some((x) => x.id === top.id));
        });
        if (!ok) fail('alınabilir denen taşla açılamıyor');
      } else {
        const usable = !!findAttach(took, seat) || !!findSwap(took, seat) || autoMeldGroups(took, seat).length > 0;
        if (!usable) fail(`açmış oyuncu alınan taşı kullanamıyor (${took.openMode[seat]})`);
      }
    }
    if (r < 0.05) options.push({ type: 'discard', tileId: pick(hand).id }); // geçersiz: önce çek
  } else {
    if (!s.opened[seat]) {
      const plan = autoOpenGroups(s, seat);
      if (plan.groups.length) options.push({ type: 'open', groups: viaIds(s, uid, plan.groups) });
      // Arayüzün "EL AÇ" planı sunucuda reddedilmemeli.
      const held = heldTakenTile(s, seat);
      const covers = !held || plan.groups.some((g) => g.some((x) => x.id === held.id));
      if (s.indicator && covers && canOpen(plan.groups, s.indicator, plan.mode)) {
        try {
          applyAction(s, { type: 'open', groups: viaIds(s, uid, plan.groups) }, uid);
        } catch (e) {
          fail(`EL AÇ planı reddedildi: ${(e as Error).message}`);
        }
      }
      if (rand() < 0.1) options.push({ type: 'open', groups: [hand.slice(0, 3)] }); // çoğu zaman geçersiz
      if (rand() < 0.1) {
        const pairs = autoOpenGroups(s, seat, 'pairs');
        if (pairs.groups.length) options.push({ type: 'open', groups: viaIds(s, uid, pairs.groups) });
      }
    } else {
      const melds = autoMeldGroups(s, seat);
      if (melds.length) options.push({ type: 'meld', groups: viaIds(s, uid, melds) });
      const at = findAttach(s, seat);
      if (at) options.push(at);
      const sw = findSwap(s, seat);
      if (sw) options.push(sw);
      if (rand() < 0.3) options.push({ type: 'autoAttach' });
      // Rastgele bir pere rastgele taş işlemeyi dene
      const owners = [0, 1, 2, 3].filter((o) => s.table[o].length);
      if (owners.length && hand.length) {
        const o = pick(owners);
        const m = pick(s.table[o]);
        options.push({ type: 'attach', meldOwner: o, meldId: m.id, tileId: pick(hand).id });
        options.push({ type: 'swap', meldOwner: o, meldId: m.id, tileId: pick(hand).id });
      }
    }
    if (s.drewFromDiscard && rand() < 0.3) options.push({ type: 'returnDiscard' });
    if (hand.length) {
      options.push({ type: 'discard', tileId: pick(hand).id });
      options.push({ type: 'discard', tileId: pick(hand).id });
    }
    if (rand() < 0.02) options.push({ type: 'drawPile' }); // geçersiz: önce at
  }
  // Açma ve işleme hamlelerine biraz öncelik ver
  const preferred = options.filter((a) => a.type === 'open' || a.type === 'meld' || a.type === 'attach' || a.type === 'swap');
  const action = preferred.length && rand() < 0.7 ? pick(preferred) : pick(options);
  stats.humanMoves++;
  const out = attempt(s, action, uid);
  if (out && action.type === 'open') {
    stats.opens++;
    if (out.openMode[seat] === 'pairs') stats.pairOpens++;
  }
  return out;
}

const SPECTATORS = ['sam', 'tina', 'umut'];

function playMatch(m: number) {
  const handsChoice = pick([3, 5, 7, 9, 11]);
  let s = waitingTable('alice', 'Alice');
  s = applyAction(s, { type: 'join', name: 'Bob' }, 'bob');
  if (rand() < 0.3) s = applyAction(s, { type: 'vacate' }, 'bob');
  s = applyAction(s, { type: 'begin', fillBots: true, hands: handsChoice }, 'alice');
  check(s, `m${m} başlangıç`);
  let guard = 0;
  let prev = s;
  const humanTimeoutRate = rand() * 0.25;
  while (guard++ < 20_000) {
    stats.steps++;
    const where = `m${m} el${s.handNo} v${s.version}`;
    if (s.phase === 'finished') {
      if (s.result) {
        stats.hands++;
        if (s.result.winner === null) stats.draws++;
        else stats.winners++;
        if (s.result.okeyOut) stats.okeyOut++;
        if (s.result.elden) stats.elden++;
        stats.fines += s.result.fines.filter((f) => f > 0).length;
      }
      if (matchOver(s)) break;
      // Bazen kimse "sonraki el"e basmaz: sunucu süpürücüsü 25 sn sonra el dağıtır.
      if (rand() < 0.3) {
        const r = settle(s, clock + 26_000, clock);
        if (r === 'drop' || r === 'keep') {
          if (!s.seats.some((x) => x.type === 'human')) break;
          fail(`${where}: biten el ilerlemedi (${r})`);
          break;
        }
        s = r;
      } else {
        const humans = s.seats.filter((x) => x.type === 'human');
        if (!humans.length) break;
        s = applyAction(s, { type: 'nextHand' }, pick(humans).userId);
        // İkinci tıklama hata vermeli ama durumu bozmamalı
        attempt(s, { type: 'nextHand' }, humans[0].userId);
      }
      if (s.phase !== 'playing') fail(`${where}: yeni el başlamadı`);
      if (s.hands[s.turn].length !== 22 || s.pile.length !== 20) fail(`${where}: dağıtım hatalı`);
      check(s, where, prev);
      prev = s;
      continue;
    }

    // Masa olayları: izleyici bot yerine oturur, oyuncu kalkar, kuran bitirir.
    const ev = rand();
    if (ev < 0.004) {
      const who = SPECTATORS.find((u) => seatOf(s, u) < 0);
      const bots = s.seats.filter((x) => x.type === 'bot');
      if (who && bots.length) {
        const next = attempt(s, { type: 'sit', name: who, seat: pick(bots).seat }, who);
        if (next) { s = next; stats.sits++; check(s, `${where} otur`, prev); prev = s; }
      }
    } else if (ev < 0.007) {
      const humans = s.seats.filter((x) => x.type === 'human');
      if (humans.length > 1) {
        const h = pick(humans);
        const next = attempt(s, { type: 'leave', userId: h.userId }, h.userId);
        if (next) { s = next; stats.leaves++; check(s, `${where} ayrıl`, prev); prev = s; }
      }
    } else if (ev < 0.0075) {
      const next = attempt(s, { type: 'endMatch' }, s.hostId);
      if (next) {
        s = next; stats.endMatch++;
        if (!matchOver(s)) fail(`${where}: endMatch maçı bitirmedi`);
        check(s, `${where} bitir`, prev);
        break;
      }
    } else if (ev < 0.0078) {
      const next = attempt(s, { type: 'reset' }, s.hostId);
      if (next) { s = next; stats.resets++; check(s, `${where} sıfırla`, prev); prev = s; continue; }
    }

    const seat = s.seats[s.turn];
    if (!hasLegalMove(s)) fail(`${where}: sıra ${s.turn} sıkıştı (mustDiscard=${s.mustDiscard})`);
    let next: Kule101State | null;
    if (seat.type === 'bot') {
      // Bot: süre dolunca sunucu tick() ile oynar.
      clock = Math.max(clock, s.turnDeadline);
      next = tick(s, clock);
      if (next.version === s.version) fail(`${where}: bot ${s.turn} oynamadı`);
      if (next.phase === 'playing' && next.turn === s.turn) fail(`${where}: bot turu bitmedi`);
    } else if (seat.auto || rand() < humanTimeoutRate) {
      // Süre doldu: hurry/tick.
      if (s.turnDeadline - clock > HUMAN_TURN_MS + 1000) fail(`${where}: süre çok uzun`);
      clock = Math.max(clock, s.turnDeadline);
      const early = tick(s, s.turnDeadline - 5_000);
      if (early.version !== s.version) fail(`${where}: süre dolmadan oynandı`);
      next = tick(s, clock);
      stats.timeouts++;
      if (next.version === s.version) fail(`${where}: süre doldu ama sıra geçmedi`);
      if (next.phase === 'playing' && next.turn === s.turn) fail(`${where}: süre doldu ama tur bitmedi`);
    } else {
      clock += 400 + Math.floor(rand() * 3000);
      next = humanMove(s);
      // Sırası olmayan biri hamle yapamamalı
      const other = s.seats.find((x, i) => i !== s.turn && x.type === 'human');
      if (other && attempt(s, { type: 'drawPile' }, other.userId)) fail(`${where}: sırası olmayan çekti`);
      if (next) next = roundTrip(next);
    }
    if (next) {
      check(next, where, s);
      // İnsan turu çok uzun sürmesin: her insan hamlesi sınırlı sayıda.
      s = next;
      prev = s;
    }
    if (fails.length >= 40) break;
  }
  if (guard >= 20_000) fail(`m${m}: maç bitmedi (el ${s.handNo}, faz ${s.phase})`);
  if (s.phase !== 'finished' && !fails.length) fail(`m${m}: maç bitmeden döngü bitti`);
  stats.matches++;
}

const started = performance.now();
for (let m = 0; m < MATCHES && fails.length < 40; m++) playMatch(m);
console.log(JSON.stringify({ ...stats, ms: Math.round(performance.now() - started), failCount: fails.length, fails }, null, 2));
if (fails.length) process.exit(1);
