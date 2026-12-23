// LinkUp XI testi: arama, soru üretimi ve botlu/insanlı tam maçlar.
//   node --experimental-strip-types scripts/sim-linkup.ts [maç sayısı]
import { CLUB_BY_CODE } from '../src/lib/games/linkup/data';
import { PLAYERS, searchPlayers } from '../src/lib/games/linkup/players-db';
import { applyAction, FAME_Q, makeQuestion, tick, validAnswers, waitingMatch } from '../src/lib/games/linkup/engine';
import { MAX_ROUNDS, WIN_ROUNDS } from '../src/lib/games/linkup/meta';
import type { BotLevel, LinkupMode, LinkupState } from '../src/lib/games/linkup/types';

let fails = 0;
const fail = (msg: string) => { fails += 1; if (fails < 40) console.log('HATA:', msg); };
function rngOf(seed: number) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 1e9) / 1e9; };
}

/* 1) Arama */
const t0 = Date.now();
const SEARCH: [string, string][] = [
  ['hakan suk', 'Hakan Şükür'], ['alex souza', 'Alex de Souza'], ['icardi', 'Mauro Icardi'], ['arda gul', 'Arda Güler'],
  ['ozil', 'Mesut Özil'], ['dzeko', 'Edin Džeko'], ['muslera', 'Fernando Muslera'], ['quaresma', 'Ricardo Quaresma'],
  ['cristiano', 'Cristiano Ronaldo'], ['van persie', 'Robin van Persie'], ['osimhen', 'Victor Osimhen'], ['hagi', 'Gheorghe Hagi'],
  ['kerem akt', 'Kerem Aktürkoğlu'], ['MERTENS', 'Dries Mertens'], ['emre bel', 'Emre Belözoğlu'], ['burak yil', 'Burak Yılmaz'],
];
for (const [q, want] of SEARCH) {
  const got = searchPlayers(q, 8).map((p) => p.name);
  if (!got.includes(want)) fail(`arama "${q}" → ${want} yok: ${got.join(', ')}`);
}
const tq = Date.now();
for (let i = 0; i < 200; i++) searchPlayers(['ro', 'ali', 'mehmet', 'silva', 'van d'][i % 5], 8);
const perSearch = (Date.now() - tq) / 200;
if (perSearch > 25) fail(`arama yavaş: ${perSearch.toFixed(1)} ms`);
console.log(`oyuncu ${PLAYERS.length}, yükleme+arama ${tq - t0} ms, arama başına ${perSearch.toFixed(2)} ms`);

/* 2) Soru üretimi: her soru cevaplanabilir olmalı */
const modes: LinkupMode[] = ['classic', 'career', 'country', 'reverse'];
const tp = Date.now();
for (const mode of modes) {
  for (const level of [1, 2, 3] as BotLevel[]) {
    const rng = rngOf(mode.length * 31 + level);
    const used: string[] = [];
    let famousAns = 0;
    for (let i = 0; i < 250; i++) {
      const q = makeQuestion(mode, used, rng, 1_000_000, level);
      const ans = validAnswers(q);
      if (!ans.length) { fail(`${mode}/${level}: cevapsız soru ${JSON.stringify(q)}`); continue; }
      if (ans.some((p) => p.fame >= FAME_Q)) famousAns += 1;
      if (q.kind === 'classic' && (!CLUB_BY_CODE.has(q.a) || !CLUB_BY_CODE.has(q.b) || q.a === q.b)) fail(`classic kulüp hatası ${q.a}-${q.b}`);
      if (q.kind === 'career' && (q.path.length < 3 || q.path.some((c) => !CLUB_BY_CODE.has(c)))) fail(`career yol hatası ${q.pid}`);
      if (q.kind === 'reverse' && (!q.name || q.need < 1 || q.need >= (q.total ?? 0))) fail(`reverse hatası ${JSON.stringify(q)}`);
      used.push(q.kind === 'classic' ? `c:${q.a}-${q.b}` : q.kind === 'country' ? `y:${q.club}-${q.country}` : `${q.kind === 'career' ? 'k' : 'r'}:${q.pid}`);
    }
    if (famousAns < 240) fail(`${mode}/${level}: tanınmış cevabı olmayan çok soru (${250 - famousAns})`);
  }
}
console.log(`soru üretimi 3000 soru ${Date.now() - tp} ms`);

/* 3) Tam maçlar: bot + rastgele cevaplayan insan, ya da iki insan */
const matches = Number(process.argv[2] || 120);
let finished = 0, rounds = 0, timeouts = 0;
for (let m = 0; m < matches; m++) {
  const rng = rngOf(1000 + m);
  const mode = modes[m % 4];
  const level = ((m >> 2) % 3 + 1) as BotLevel;
  const twoHumans = m % 5 === 0;
  let now = 1_700_000_000_000 + m * 1e7;
  let s: LinkupState = waitingMatch('u1', 'Ali');
  if (twoHumans) s = applyAction(s, { type: 'join', name: 'Veli' }, 'u2', now, rng);
  s = applyAction(s, { type: 'begin', mode, vsBot: !twoHumans, level }, 'u1', now, rng);
  let lastVersion = s.version;
  let guard = 0;
  while (s.phase !== 'finished' && guard++ < 5000) {
    now += 250 + Math.floor(rng() * 900);
    // İnsan(lar) arada bir cevap verir: bazen doğru, bazen yanlış, bazen yazım çöpü.
    for (const uid of twoHumans ? ['u1', 'u2'] : ['u1']) {
      if (s.phase !== 'playing' || !s.q || rng() > 0.12) continue;
      try {
        let id: string;
        const r = rng();
        if (s.q.kind === 'reverse') {
          const p = validAnswers(s.q)[0];
          id = r < 0.5 ? p.clubs[Math.floor(rng() * p.clubs.length)] : ['GS', 'FB', 'RMA', 'BAR', 'XXX'][Math.floor(rng() * 5)];
        } else if (r < 0.35) {
          const ans = validAnswers(s.q);
          id = ans[Math.floor(rng() * ans.length)].id;
        } else if (r < 0.95) id = PLAYERS[Math.floor(rng() * 3000)].id;
        else id = 'yok-boyle-biri';
        const before = s.version;
        s = applyAction(s, { type: 'answer', id }, uid, now, rng);
        if (s.version < before) fail('versiyon geriledi');
      } catch (e) {
        const msg = (e as Error).message;
        if (!/bekle|Listeden|Bilinmeyen kulüp|zaten bulundu|Süre doldu|tur oynanmıyor/.test(msg)) fail(`beklenmeyen hata: ${msg}`);
      }
    }
    const prevRound = s.round;
    const prevPhase = s.phase;
    s = tick(s, now, rng);
    if (s.version < lastVersion) fail('tick versiyonu geriledi');
    lastVersion = s.version;
    if (s.round > prevRound) rounds += 1;
    if (prevPhase === 'playing' && s.phase !== 'playing' && s.result?.winner === null) timeouts += 1;
    if (s.phase === 'roundEnd' && !s.result) fail('tur sonunda sonuç yok');
    if (s.score.some((x) => x > WIN_ROUNDS)) fail('skor sınırı aşıldı');
    if (s.round > MAX_ROUNDS + 1) fail(`tur sayısı aşıldı ${s.round}`);
  }
  if (s.phase !== 'finished') { fail(`maç bitmedi: ${mode}/${level} tur ${s.round} faz ${s.phase}`); continue; }
  finished += 1;
  if (s.winner !== null && s.score[s.winner] < Math.max(...s.score)) fail('kazanan yanlış');
  // Rövanş da başlayabilmeli.
  const re = applyAction(s, { type: 'rematch' }, 'u1', now + 1000, rng);
  if (re.phase !== 'playing' || re.score[0] + re.score[1] !== 0) fail('rövanş başlamadı');
}
console.log(`maç ${finished}/${matches} bitti · ${rounds} tur · ${timeouts} süre dolumu`);

/* 4) Botun yerine oturma ve ayrılma */
{
  const rng = rngOf(7);
  let s = applyAction(waitingMatch('u1', 'Ali'), { type: 'begin', mode: 'classic', vsBot: true, level: 2 }, 'u1', 1e12, rng);
  s = applyAction(s, { type: 'sit', name: 'Ayşe', seat: 1 }, 'u3', 1e12 + 10, rng);
  if (s.seats[1].type !== 'human' || s.plan) fail('bot yerine oturma');
  s = applyAction(s, { type: 'leave', userId: 'u3' }, 'u3', 1e12 + 20, rng);
  if (s.phase !== 'finished' || s.winner !== 0) fail('ayrılan oyuncu maçı kaybetmeli');
}

if (fails) { console.log(`\n${fails} HATA`); process.exit(1); }
console.log('\nlinkup tamam');
