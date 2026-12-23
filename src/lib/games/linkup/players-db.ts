import { CLUB_BY_CODE, norm, type Footballer } from './data';
import { PLAYER_LINES } from './players';

/**
 * Oyuncu veri seti (Wikidata'dan üretilir, ~30 bin oyuncu). Büyük olduğu için
 * yalnızca sunucuda kullanılır; tarayıcı aramayı /api/games/linkup üzerinden yapar.
 */

function parse(): Footballer[] {
  const out: Footballer[] = [];
  for (const line of PLAYER_LINES.split('\n')) {
    if (!line) continue;
    const [id, name, alias, countries, born, fame, dated, clubs] = line.split('|');
    const list = clubs.split(' ').filter((c) => CLUB_BY_CODE.has(c));
    if (!id || !name || !list.length) continue;
    const cs = countries.split(',').filter(Boolean);
    out.push({
      id,
      name,
      alias: alias || '',
      country: cs[0] ?? '',
      countries: cs,
      born: Number(born) || 0,
      fame: Number(fame) || 0,
      dated: dated === '1',
      clubs: list,
    });
  }
  // Tanınmış oyuncular önce: arama sonuçları ve örnek cevaplar bu sırayı izler.
  return out.sort((a, b) => b.fame - a.fame);
}

export const PLAYERS: Footballer[] = parse();
export const PLAYER_BY_ID = new Map(PLAYERS.map((p) => [p.id, p]));
export const COUNTRIES = [...new Set(PLAYERS.flatMap((p) => p.countries))].sort();

const BY_CLUB = new Map<string, Footballer[]>();
for (const p of PLAYERS) {
  for (const c of p.clubs) {
    let list = BY_CLUB.get(c);
    if (!list) BY_CLUB.set(c, (list = []));
    list.push(p);
  }
}
export const playersOfClub = (code: string) => BY_CLUB.get(code) ?? [];

/** Verilen kulüplerin hepsinde oynamış oyuncular (tanınırlık sırasıyla). */
export function playersWithClubs(codes: string[]): Footballer[] {
  if (!codes.length) return [];
  const lists = codes.map(playersOfClub).sort((a, b) => a.length - b.length);
  return lists[0].filter((p) => codes.every((c) => p.clubs.includes(c)));
}

export function playersWithClubCountry(club: string, country: string): Footballer[] {
  return playersOfClub(club).filter((p) => p.countries.includes(country));
}

/* ── Arama ── */
const WORDS = new Map<string, string[]>();
const FULL = new Map<string, string[]>();
for (const p of PLAYERS) {
  const names = [norm(p.name)];
  if (p.alias) names.push(norm(p.alias));
  FULL.set(p.id, names);
  WORDS.set(p.id, [...new Set(names.flatMap((n) => n.split(' ')))]);
}

/**
 * Yazılan metne uyan oyuncular. Sıra: adın başı, tüm kelimelerin baş harfleri
 * ("alex souza" → Alex de Souza), adın içinde geçen. Her grupta tanınmışlar önce.
 */
export function searchPlayers(query: string, limit = 8): Footballer[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const tokens = q.split(' ');
  const starts: Footballer[] = [];
  const words: Footballer[] = [];
  const has: Footballer[] = [];
  for (const p of PLAYERS) {
    const full = FULL.get(p.id) as string[];
    if (full.some((n) => n.startsWith(q))) { starts.push(p); if (starts.length >= limit) break; continue; }
    if (words.length < limit) {
      const ws = WORDS.get(p.id) as string[];
      if (tokens.every((t) => ws.some((w) => w.startsWith(t)))) { words.push(p); continue; }
    }
    if (has.length < limit && q.length >= 3 && full.some((n) => n.includes(q))) has.push(p);
  }
  return [...starts, ...words, ...has].slice(0, limit);
}
