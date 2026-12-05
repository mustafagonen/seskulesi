import {
  CLUB_BY_CODE,
  CLUBS,
  COUNTRIES,
  PLAYERS,
  PLAYER_BY_ID,
  playersWithClubCountry,
  playersWithClubs,
  type Footballer,
} from './data';
import type { BotLevel, LinkupAction, LinkupMode, LinkupSeat, LinkupState, Question } from './types';

export const WIN_ROUNDS = 3;
export const MAX_ROUNDS = 12;
export const ROUND_MS: Record<LinkupMode, number> = { classic: 30_000, career: 45_000, country: 30_000, reverse: 40_000 };
export const ROUND_END_MS = 4_500;
export const LOCK_MS = 2_500;
export const CAREER_STEP_MS = 5_000;
export const MODE_NAMES: Record<LinkupMode, string> = {
  classic: 'Klasik',
  career: 'Kariyer Yolu',
  country: 'Takım + Ülke',
  reverse: 'Ters',
};
export const BOT_NAMES: Record<BotLevel, string> = { 1: 'Çaylak Bot', 2: 'Taktik Bot', 3: 'Hoca Bot' };

type Rng = () => number;
const pick = <T,>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];
const between = (lo: number, hi: number, rng: Rng) => lo + rng() * (hi - lo);

/* ── Soru havuzları (bir kez hesaplanır) ── */
interface Pools {
  pairs: { a: string; b: string; n: number }[];
  countryQs: { club: string; country: string; n: number }[];
  longCareers: Footballer[];
}
let pools: Pools | null = null;
function getPools(): Pools {
  if (pools) return pools;
  const codes = CLUBS.map((c) => c.code);
  const pairs: Pools['pairs'] = [];
  for (let i = 0; i < codes.length; i += 1) {
    for (let j = i + 1; j < codes.length; j += 1) {
      const n = playersWithClubs([codes[i], codes[j]]).length;
      if (n >= 2 && n <= 12) pairs.push({ a: codes[i], b: codes[j], n });
    }
  }
  const bigCountries = COUNTRIES.filter((c) => PLAYERS.filter((p) => p.country === c).length >= 8);
  const countryQs: Pools['countryQs'] = [];
  for (const country of bigCountries) {
    for (const club of codes) {
      const n = playersWithClubCountry(club, country).length;
      if (n >= 1 && n <= 5) countryQs.push({ club, country, n });
    }
  }
  const longCareers = PLAYERS.filter((p) => p.clubs.length >= 4);
  pools = { pairs, countryQs, longCareers };
  return pools;
}

export function validAnswers(q: Question): Footballer[] {
  switch (q.kind) {
    case 'classic': return playersWithClubs([q.a, q.b]);
    case 'country': return playersWithClubCountry(q.club, q.country);
    case 'career': return [PLAYER_BY_ID.get(q.pid) as Footballer];
    case 'reverse': return [PLAYER_BY_ID.get(q.pid) as Footballer];
  }
}

function questionKey(q: Question) {
  switch (q.kind) {
    case 'classic': return `c:${q.a}-${q.b}`;
    case 'country': return `y:${q.club}-${q.country}`;
    case 'career': return `k:${q.pid}`;
    case 'reverse': return `r:${q.pid}`;
  }
}

export function makeQuestion(mode: LinkupMode, used: string[], rng: Rng, now: number): Question {
  const p = getPools();
  for (let tries = 0; tries < 60; tries += 1) {
    let q: Question;
    if (mode === 'classic') {
      const s = pick(p.pairs, rng);
      q = rng() < 0.5 ? { kind: 'classic', a: s.a, b: s.b } : { kind: 'classic', a: s.b, b: s.a };
    } else if (mode === 'country') {
      const s = pick(p.countryQs, rng);
      q = { kind: 'country', club: s.club, country: s.country };
    } else if (mode === 'career') {
      const player = pick(p.longCareers, rng);
      q = { kind: 'career', pid: player.id, path: player.clubs.slice(0, 8), shown: 1, nextAt: now + CAREER_STEP_MS };
    } else {
      const player = pick(p.longCareers, rng);
      q = { kind: 'reverse', pid: player.id, need: Math.min(3, player.clubs.length - 1), found: [] };
    }
    if (!used.includes(questionKey(q))) return q;
  }
  const fallback = pick(p.pairs, rng);
  return { kind: 'classic', a: fallback.a, b: fallback.b };
}

/* ── Durum kurucuları ── */
const openSeat = (): LinkupSeat => ({ type: 'open', userId: '', name: '' });

export function waitingMatch(hostId: string, name: string): LinkupState {
  return {
    version: 1,
    phase: 'lobby',
    mode: 'classic',
    level: 2,
    hostId,
    seats: [{ type: 'human', userId: hostId, name }, openSeat()],
    score: [0, 0],
    round: 0,
    q: null,
    roundStartedAt: 0,
    deadline: 0,
    nextAt: 0,
    lockUntil: [0, 0],
    wrong: [0, 0],
    plan: null,
    result: null,
    winner: null,
    used: [],
    lastText: 'Rakip bekleniyor…',
  };
}

export function seatOf(state: LinkupState, userId: string): number {
  return state.seats.findIndex((s) => s.type === 'human' && s.userId === userId);
}

const botSeat = (state: LinkupState) => state.seats.findIndex((s) => s.type === 'bot');

function planBot(state: LinkupState, now: number, rng: Rng): LinkupState['plan'] {
  const seat = botSeat(state);
  const q = state.q;
  if (seat < 0 || !q) return null;
  const lvl = state.level;
  const accuracy = [0, 0.45, 0.72, 0.93][lvl];
  if (q.kind === 'career') {
    const k = Math.min(q.path.length, [0, 5, 3, 2][lvl] + (rng() < 0.4 ? 1 : 0));
    return { at: now + (k - 1) * CAREER_STEP_MS + between(1500, 4000, rng), correct: rng() < accuracy + 0.05 };
  }
  if (q.kind === 'reverse') {
    return { at: now + between(...([[0, 0], [7000, 12000], [4000, 8000], [2500, 5000]][lvl] as [number, number]), rng), correct: true };
  }
  const [lo, hi] = ([[0, 0], [9000, 20000], [5000, 13000], [2500, 7500]][lvl] as [number, number]);
  return { at: now + between(lo, hi, rng), correct: rng() < accuracy };
}

function startRound(state: LinkupState, now: number, rng: Rng): LinkupState {
  const q = makeQuestion(state.mode, state.used, rng, now);
  const next: LinkupState = {
    ...state,
    phase: 'playing',
    round: state.round + 1,
    q,
    roundStartedAt: now,
    deadline: now + ROUND_MS[state.mode],
    nextAt: 0,
    lockUntil: [0, 0],
    result: null,
    used: [...state.used, questionKey(q)].slice(-60),
    lastText: `${state.round + 1}. tur başladı.`,
    version: state.version + 1,
  };
  return { ...next, plan: planBot(next, now, rng) };
}

function sample(q: Question, rng: Rng): string[] {
  if (q.kind === 'reverse') {
    const p = PLAYER_BY_ID.get(q.pid) as Footballer;
    return p.clubs.map((c) => CLUB_BY_CODE.get(c)?.name ?? c);
  }
  const list = [...validAnswers(q)];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.slice(0, 4).map((p) => p.name);
}

function endRound(state: LinkupState, winner: number | null, by: string, now: number, rng: Rng): LinkupState {
  const q = state.q as Question;
  const score: [number, number] = [state.score[0], state.score[1]];
  if (winner !== null) score[winner] += 1;
  const lead = score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1;
  const done = Math.max(score[0], score[1]) >= WIN_ROUNDS || (state.round >= MAX_ROUNDS && lead !== null);
  const result = { winner, answers: sample(q, rng), by };
  const name = winner !== null ? state.seats[winner].name : '';
  return {
    ...state,
    score,
    result,
    plan: null,
    phase: done ? 'finished' : 'roundEnd',
    winner: done ? lead : null,
    nextAt: done ? 0 : now + ROUND_END_MS,
    lastText: winner !== null ? `${name} turu aldı.` : 'Süre doldu, tur berabere.',
    version: state.version + 1,
  };
}

function lock(state: LinkupState, seat: number, now: number, text: string): LinkupState {
  const lockUntil: [number, number] = [state.lockUntil[0], state.lockUntil[1]];
  lockUntil[seat] = now + LOCK_MS;
  const wrong: [number, number] = [state.wrong[0], state.wrong[1]];
  wrong[seat] += 1;
  return { ...state, lockUntil, wrong, lastText: text, version: state.version + 1 };
}

/** Bir koltuğun cevabını işler. Hata durumunda Türkçe mesajla fırlatır. */
export function answer(state: LinkupState, seat: number, id: string, now: number, rng: Rng = Math.random, force = false): LinkupState {
  if (state.phase !== 'playing' || !state.q) throw new Error('Şu an tur oynanmıyor.');
  if (!force && now < state.lockUntil[seat]) throw new Error('Yanlış cevap verdin, kısa süre bekle.');
  if (now >= state.deadline) throw new Error('Süre doldu.');
  const q = state.q;
  const name = state.seats[seat].name;
  if (q.kind === 'reverse') {
    const club = CLUB_BY_CODE.get(id);
    if (!club) throw new Error('Bilinmeyen kulüp.');
    if (q.found.some((f) => f.club === id)) throw new Error('Bu kulüp zaten bulundu.');
    const p = PLAYER_BY_ID.get(q.pid) as Footballer;
    if (!p.clubs.includes(id)) return lock(state, seat, now, `${name}: ${club.name} yanlış.`);
    const found = [...q.found, { club: id, by: seat }];
    const mine = found.filter((f) => f.by === seat).length;
    const next: LinkupState = { ...state, q: { ...q, found }, version: state.version + 1, lastText: `${name}: ${club.name} doğru!` };
    return mine >= q.need ? endRound(next, seat, name, now, rng) : next;
  }
  const player = PLAYER_BY_ID.get(id);
  if (!player) throw new Error('Listeden bir oyuncu seç.');
  const ok = q.kind === 'classic'
    ? player.clubs.includes(q.a) && player.clubs.includes(q.b)
    : q.kind === 'country'
      ? player.country === q.country && player.clubs.includes(q.club)
      : player.id === q.pid;
  if (!ok) return lock(state, seat, now, `${name}: ${player.name} yanlış.`);
  return endRound(state, seat, player.name, now, rng);
}

function botMove(state: LinkupState, now: number, rng: Rng): LinkupState {
  const seat = botSeat(state);
  const q = state.q;
  if (seat < 0 || !q || !state.plan) return state;
  if (!state.plan.correct) return { ...state, plan: null, version: state.version + 1 };
  const bot = state.seats[seat];
  const foot = { ...state, seats: state.seats } as LinkupState;
  if (q.kind === 'reverse') {
    const p = PLAYER_BY_ID.get(q.pid) as Footballer;
    const left = p.clubs.filter((c) => !q.found.some((f) => f.club === c));
    if (!left.length) return { ...state, plan: null };
    const next = answer(foot, seat, pick(left, rng), now, rng, true);
    const mine = (next.q as Extract<Question, { kind: 'reverse' }>).found.filter((f) => f.by === seat).length;
    if (next.phase === 'playing' && mine < q.need) {
      return { ...next, plan: { at: now + between(...([[0, 0], [5000, 9000], [3000, 6000], [2000, 4000]][state.level] as [number, number]), rng), correct: true } };
    }
    return next;
  }
  const choices = validAnswers(q);
  if (!choices.length) return { ...state, plan: null };
  void bot;
  return answer(foot, seat, pick(choices, rng).id, now, rng, true);
}

const LINKUP_LOBBY_IDLE_MS = 15 * 60_000;
const LINKUP_FINISHED_IDLE_MS = 45_000;

/** Süre dolunca tur kendiliğinden biter. Terk edilen maç kayıttan düşer. */
export function settle(state: LinkupState, now: number, updatedAt: number, rng: Rng = Math.random, maxSteps = 3): LinkupState | 'drop' | 'keep' {
  const human = state.seats.some((s) => s.type === 'human');
  if (state.phase === 'lobby') {
    if (!human || now - updatedAt > LINKUP_LOBBY_IDLE_MS) return 'drop';
    return 'keep';
  }
  if (state.phase === 'finished') {
    if (!human || now - updatedAt > LINKUP_FINISHED_IDLE_MS) return 'drop';
    return 'keep';
  }
  const due = state.phase === 'roundEnd' ? state.nextAt : state.deadline;
  const abandoned = !human || now - due > 15_000;
  if (!abandoned && due - now > 300 && !(state.plan && now >= state.plan.at)) return 'keep';
  let cur = state;
  for (let i = 0; i < (abandoned ? maxSteps : 1); i++) {
    if (cur.phase === 'lobby' || cur.phase === 'finished') break;
    const mark = cur.phase === 'roundEnd' ? cur.nextAt : cur.deadline;
    const clock = abandoned ? Math.max(now, mark + 1) : now;
    const next = tick(cur, clock, rng);
    if (next.version === cur.version) return abandoned ? 'drop' : 'keep';
    cur = next;
    if (!abandoned) break;
  }
  if (!human || (abandoned && cur.phase === 'finished')) return 'drop';
  if (cur.version === state.version) return 'keep';
  return cur;
}

/** Zaman akışı: ipucu açma, bot hamlesi, süre dolumu ve sonraki tur. */
export function tick(state: LinkupState, now: number, rng: Rng = Math.random): LinkupState {
  let s = state;
  for (let i = 0; i < 4; i += 1) {
    const before = s.version;
    if (s.phase === 'roundEnd' && now >= s.nextAt) {
      s = startRound(s, now, rng);
    } else if (s.phase === 'playing' && s.q) {
      const q = s.q;
      if (q.kind === 'career' && q.shown < q.path.length && now >= q.nextAt) {
        s = { ...s, q: { ...q, shown: q.shown + 1, nextAt: q.nextAt + CAREER_STEP_MS }, version: s.version + 1 };
      } else if (now >= s.deadline) {
        s = endRound(s, null, '', now, rng);
      } else if (s.plan && now >= s.plan.at) {
        s = botMove(s, now, rng);
      }
    }
    if (s.version === before) break;
  }
  return s;
}

export function applyAction(state: LinkupState, action: LinkupAction, userId: string, now: number, rng: Rng = Math.random): LinkupState {
  const seat = seatOf(state, userId);
  switch (action.type) {
    case 'sit': {
      if (seat >= 0) return state;
      const target = state.seats[action.seat];
      if (!target || target.type !== 'bot') throw new Error('Bu koltukta bot yok.');
      const seats = [...state.seats] as LinkupState['seats'];
      seats[action.seat] = { type: 'human', userId, name: action.name || 'Oyuncu' };
      return {
        ...state,
        seats,
        plan: null,
        lastText: `${action.name || 'Oyuncu'} ${target.name} yerine geçti.`,
        version: state.version + 1,
      };
    }
    case 'join': {
      if (seat >= 0) return state;
      if (state.phase !== 'lobby') throw new Error('Maç başlamış. Botun yerine geçebilirsin.');
      const free = state.seats.findIndex((s) => s.type === 'open');
      if (free < 0) throw new Error('Masa dolu.');
      const seats = [...state.seats] as LinkupState['seats'];
      seats[free] = { type: 'human', userId, name: action.name || 'Oyuncu' };
      return { ...state, seats, lastText: `${action.name} masaya oturdu.`, version: state.version + 1 };
    }
    case 'leave': {
      if (seat < 0) return state;
      if (state.phase === 'lobby') {
        const seats = [...state.seats] as LinkupState['seats'];
        seats[seat] = openSeat();
        const other = seats.findIndex((x) => x.type === 'human');
        return { ...state, seats, hostId: other >= 0 ? seats[other].userId : state.hostId, version: state.version + 1 };
      }
      if (state.phase === 'finished') {
        const seats = [...state.seats] as LinkupState['seats'];
        seats[seat] = openSeat();
        return { ...state, seats, version: state.version + 1 };
      }
      const other = 1 - seat;
      const seats = [...state.seats] as LinkupState['seats'];
      seats[seat] = openSeat();
      return {
        ...state, seats, phase: 'finished', winner: other, plan: null,
        lastText: `${state.seats[seat].name} ayrıldı, maçı ${state.seats[other].name} kazandı.`, version: state.version + 1,
      };
    }
    case 'begin': {
      if (state.hostId !== userId) throw new Error('Maçı sadece masayı kuran başlatır.');
      if (state.phase !== 'lobby') throw new Error('Maç zaten başladı.');
      let seats = state.seats;
      const lvl = ([1, 2, 3].includes(action.level) ? action.level : 2) as BotLevel;
      if (seats[1].type === 'open') {
        if (!action.vsBot) throw new Error('Rakip bekleniyor.');
        seats = [seats[0], { type: 'bot', userId: '', name: BOT_NAMES[lvl] }];
      }
      const mode = (['classic', 'career', 'country', 'reverse'] as const).includes(action.mode) ? action.mode : 'classic';
      return startRound({ ...state, seats, mode, level: lvl, score: [0, 0], round: 0, used: [], wrong: [0, 0], winner: null }, now, rng);
    }
    case 'answer': {
      if (seat < 0) throw new Error('Bu masada yerin yok.');
      return answer(state, seat, action.id, now, rng);
    }
    case 'rematch': {
      if (seat < 0) throw new Error('Bu masada yerin yok.');
      if (state.phase !== 'finished') throw new Error('Maç henüz bitmedi.');
      if (state.seats.some((s) => s.type === 'open')) throw new Error('Rakip masadan ayrıldı.');
      return startRound({ ...state, score: [0, 0], round: 0, used: [], wrong: [0, 0], winner: null }, now, rng);
    }
    case 'hurry': {
      if (seat < 0) throw new Error('Bu masada yerin yok.');
      return tick(state, now, rng);
    }
  }
}

export function normalizeState(raw: LinkupState): LinkupState {
  return { ...raw, lockUntil: raw.lockUntil ?? [0, 0], wrong: raw.wrong ?? [0, 0], used: raw.used ?? [], plan: raw.plan ?? null };
}
