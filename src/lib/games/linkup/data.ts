import { CLUB_DEFS } from './clubs';
import { PLAYER_LINES } from './players';

export interface Club {
  code: string;
  name: string;
  c1: string;
  c2: string;
  short: string;
}

export interface Footballer {
  id: string;
  name: string;
  country: string;
  clubs: string[];
}

/** Arama için: küçük harf, aksansız, Türkçe harfler sadeleştirilmiş. */
export function norm(s: string): string {
  return s
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/đ|ð/g, 'd')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SHORT: Record<string, string> = {
  MUN: 'MUN', MCI: 'MCI', LIV: 'LIV', CHE: 'CHE', ARS: 'ARS', TOT: 'TOT', EVE: 'EVE', NEW: 'NEW', WHU: 'WHU',
  AVL: 'AVL', LEI: 'LEI', SOU: 'SOU', RMA: 'RMA', BAR: 'FCB', ATM: 'ATM', SEV: 'SEV', VAL: 'VAL', VIL: 'VIL',
  RSO: 'RSO', ATH: 'ATH', BET: 'BET', JUV: 'JUV', MIL: 'MIL', INT: 'INT', ROM: 'ROM', NAP: 'NAP', LAZ: 'LAZ',
  FIO: 'FIO', ATA: 'ATA', PAR: 'PAR', BAY: 'FCB', BVB: 'BVB', LEV: 'B04', SCH: 'S04', WOB: 'WOB', RBL: 'RBL',
  HSV: 'HSV', BRE: 'SVW', PSG: 'PSG', OLY: 'OM', OLL: 'OL', MON: 'ASM', LIL: 'LOSC', GS: 'GS', FB: 'FB',
  BJK: 'BJK', TS: 'TS', IBFK: 'İBFK', AJX: 'AJX', PSV: 'PSV', BEN: 'SLB', POR: 'FCP', SPO: 'SCP', CEL: 'CEL',
  RAN: 'RFC', SHA: 'SHA', SAN: 'SAN', FLA: 'FLA', BOC: 'CABJ', RIV: 'CARP', MIA: 'MIA', LAG: 'LAG',
  ALN: 'ANF', ALH: 'HIL', ALI: 'ITT',
};
SHORT.BAY = 'BAY';
SHORT.BAR = 'BAR';

export const CLUBS: Club[] = CLUB_DEFS.map(([code, name, c1, c2]) => ({ code, name, c1, c2, short: SHORT[code] ?? code }));
export const CLUB_BY_CODE = new Map(CLUBS.map((c) => [c.code, c]));

function parse(): Footballer[] {
  const seen = new Set<string>();
  const out: Footballer[] = [];
  for (const raw of PLAYER_LINES.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const [name, country, clubs] = line.split('|');
    if (!name || !country || !clubs) throw new Error(`Geçersiz oyuncu satırı: ${line}`);
    const list = [...new Set(clubs.trim().split(/\s+/))];
    for (const c of list) if (!CLUB_BY_CODE.has(c)) throw new Error(`Bilinmeyen kulüp kodu ${c}: ${name}`);
    const id = norm(name).replace(/ /g, '-');
    if (seen.has(id)) throw new Error(`Yinelenen oyuncu: ${name}`);
    seen.add(id);
    out.push({ id, name, country, clubs: list });
  }
  return out;
}

export const PLAYERS: Footballer[] = parse();
export const PLAYER_BY_ID = new Map(PLAYERS.map((p) => [p.id, p]));
export const COUNTRIES = [...new Set(PLAYERS.map((p) => p.country))].sort();

const NORM_NAME = new Map(PLAYERS.map((p) => [p.id, norm(p.name)]));
const NORM_CLUB = new Map(CLUBS.map((c) => [c.code, norm(c.name)]));

/** Yazılan metne uyan oyuncular: önce ad/soyad başlangıcı, sonra içeren. */
export function searchPlayers(query: string, limit = 7): Footballer[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const starts: Footballer[] = [];
  const words: Footballer[] = [];
  const has: Footballer[] = [];
  for (const p of PLAYERS) {
    const n = NORM_NAME.get(p.id) as string;
    if (n.startsWith(q)) starts.push(p);
    else if (n.split(' ').some((w) => w.startsWith(q))) words.push(p);
    else if (n.includes(q)) has.push(p);
  }
  return [...starts, ...words, ...has].slice(0, limit);
}

export function searchClubs(query: string, limit = 7): Club[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const a: Club[] = [];
  const b: Club[] = [];
  for (const c of CLUBS) {
    const n = NORM_CLUB.get(c.code) as string;
    if (n.startsWith(q)) a.push(c);
    else if (n.includes(q) || norm(c.short) === q) b.push(c);
  }
  return [...a, ...b].slice(0, limit);
}

/** Verilen kulüplerin hepsinde oynamış oyuncular. */
export function playersWithClubs(codes: string[]): Footballer[] {
  return PLAYERS.filter((p) => codes.every((c) => p.clubs.includes(c)));
}

export function playersWithClubCountry(club: string, country: string): Footballer[] {
  return PLAYERS.filter((p) => p.country === country && p.clubs.includes(club));
}
