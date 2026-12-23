// Blackjack uzun oturum testi: binlerce el, 1–7 oyuncu, rastgele hamleler.
//   node --experimental-strip-types scripts/sim-blackjack.ts [el sayısı]
import { applyAction, emptyTable, handValue, MIN_BET, REFILL_CHIPS, SEATS, tick } from '../src/lib/games/blackjack/engine';
import type { BJCtx, BJState } from '../src/lib/games/blackjack/types';

let fails = 0;
const fail = (msg: string) => { fails += 1; if (fails < 30) console.log('HATA:', msg); };
function rngOf(seed: number) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 1e9) / 1e9; };
}

function makeCtx(seed: number, rigged = false): BJCtx {
  const rng = rngOf(seed);
  const cache = new Map<string, number[]>();
  let n = 0;
  return {
    newSeed: () => `s${seed}-${n++}`,
    deck: (s) => {
      let d = cache.get(s);
      if (!d) {
        // Hileli deste: hep 8'li çiftler + küçük kartlar → sürekli bölme, deste el ortasında biter.
        d = rigged
          ? Array.from({ length: 312 }, (_, i) => (i % 3 === 2 ? 1 : 7) + 13 * (i % 4))
          : Array.from({ length: 312 }, (_, i) => i % 52);
        if (!rigged) for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
        cache.set(s, d);
      }
      return d;
    },
  };
}

function run(seed: number, rounds: number, rigged: boolean) {
  const rng = rngOf(seed * 7 + 1);
  const ctx = makeCtx(seed, rigged);
  let s: BJState = emptyTable();
  let now = 1_700_000_000_000;
  const users = Array.from({ length: SEATS }, (_, i) => `u${i}`);
  // Masadaki herkesin toplam parası (kasa hariç) — kasaya giden/gelen dışında değişmemeli.
  const wallet = new Map<string, number>();
  let lastRound = 0;
  let stall = 0;
  const act = (uid: string, a: Record<string, unknown>) => {
    try {
      const before = s;
      const extra = a.type === 'sit' ? { name: uid, chips: wallet.get(uid) ?? 10000 } : a.type === 'rebuy' ? { chips: REFILL_CHIPS } : a.type === 'leave' ? { userId: uid } : {};
      s = applyAction(s, { ...a, ...extra } as never, uid, now, ctx);
      if (s.version < before.version) fail('sürüm geriledi');
      for (const o of s.out) wallet.set(o.userId, o.chips);
      s = JSON.parse(JSON.stringify({ ...s, out: [] }));
    } catch { /* geçersiz hamle: durum değişmemeli */ }
  };
  for (let step = 0; step < rounds * 400 && s.round < rounds; step++) {
    now += 200 + Math.floor(rng() * 1500);
    const uid = users[Math.floor(rng() * users.length)];
    const i = s.seats.findIndex((x) => x?.userId === uid);
    const seat = i >= 0 ? s.seats[i] : null;
    const r = rng();
    if (!seat) {
      if (r < 0.2) act(uid, { type: 'sit', seat: Math.floor(rng() * SEATS) });
    } else if (r < 0.004) act(uid, { type: 'leave' });
    else if (s.phase === 'betting') {
      if (seat.chips + seat.bet < MIN_BET) act(uid, { type: 'rebuy' });
      else if (seat.bet === 0 && r < 0.7) act(uid, { type: 'bet', amount: Math.min(seat.chips, [10, 50, 100, 500, 1000][Math.floor(rng() * 5)]) });
      else if (seat.bet > 0 && r < 0.6) act(uid, { type: 'ready' });
    } else if (s.phase === 'insurance' && seat.insurance === null) act(uid, { type: 'insurance', take: r < 0.4 });
    else if (s.phase === 'playing' && s.turn?.seat === i && now >= s.startAt && r < 0.85) {
      act(uid, { type: ['hit', 'stand', 'double', 'split', 'split'][Math.floor(rng() * 5)] });
    }
    // Zaman ilerler: saat dolan adımı masadaki biri ya da süpürücü işletir.
    const t = tick(s, now, ctx);
    if (t !== s) { for (const o of t.out) wallet.set(o.userId, o.chips); s = JSON.parse(JSON.stringify({ ...t, out: [] })); }

    // Değişmezler
    for (const x of s.seats) {
      if (!x) continue;
      if (!(x.chips >= 0) || !Number.isInteger(x.chips)) fail(`negatif/bozuk fiş ${x.chips}`);
      if (x.hands.length > 4) fail('4 elden fazla');
      for (const h of x.hands) for (const k of h.cards) if (!(Number.isInteger(k.c) && k.c >= 0 && k.c < 52)) fail(`bozuk kart ${k.c} round ${s.round} pos ${s.pos}`);
    }
    for (const k of s.dealer.cards) if (!(Number.isInteger(k.c) && k.c >= 0 && k.c < 52)) fail(`krupiye bozuk kart ${k.c}`);
    if (s.phase === 'playing' && s.turn) {
      const h = s.seats[s.turn.seat]?.hands[s.turn.hand];
      if (!h) fail('sıra olmayan elde');
      else if (h.done) fail('sıra bitmiş elde');
    }
    if (s.phase === 'dealer' && s.settleAt === 0) fail('krupiye zamanı yok');
    if (s.phase === 'payout' && s.seats.some((x) => x && x.hands.some((h) => !h.result))) fail('sonuçsuz el');
    if (s.phase === 'payout') {
      const dv = handValue(s.dealer.cards).total;
      if (dv < 17 && s.seats.some((x) => x?.hands.some((h) => handValue(h.cards).total <= 21 && !(h.cards.length === 2 && !h.split && handValue(h.cards).total === 21)))) fail(`krupiye 17 altında durdu ${dv}`);
    }
    // Takılma: el başladıysa belirli sürede ilerlemeli.
    if (s.round !== lastRound) { lastRound = s.round; stall = 0; }
    else if (s.phase !== 'betting' && ++stall > 2000) { fail(`takıldı: faz ${s.phase} round ${s.round}`); break; }
  }
  return s.round;
}

const N = Number(process.argv[2] || 3000);
let total = 0;
for (let seed = 1; seed <= 6; seed++) total += run(seed, Math.ceil(N / 6), false);
const rig = run(99, 200, true);
console.log(`normal ${total} el, hileli deste ${rig} el`);
if (fails) { console.log(`\n${fails} HATA`); process.exit(1); }
console.log('\nblackjack tamam');
