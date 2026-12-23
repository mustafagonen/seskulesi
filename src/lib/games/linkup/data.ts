import { CLUB_DEFS } from './clubs';

export interface Club {
  code: string;
  name: string;
  c1: string;
  c2: string;
  short: string;
}

export interface Footballer {
  /** Wikidata kimliği (Q olmadan). */
  id: string;
  name: string;
  /** Türkçe adı farklıysa (aramada da kullanılır). */
  alias: string;
  /** Gösterilen ülke (ilk milli takım). */
  country: string;
  /** Forma giydiği tüm milli takımlar; ülke sorularında hepsi doğru sayılır. */
  countries: string[];
  born: number;
  /** Tanınırlık: kaç dilde Wikipedia maddesi var. */
  fame: number;
  /** Kariyerdeki tüm kulüplerin başlangıç yılı biliniyor mu (kariyer sorusu için). */
  dated: boolean;
  /** Kulüpler, kariyer sırasıyla. */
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

/* Oyuncu veri seti büyük olduğu için yalnızca sunucuda yüklenir: bkz. players-db.ts. */

const NORM_CLUB = new Map(CLUBS.map((c) => [c.code, norm(c.name)]));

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
