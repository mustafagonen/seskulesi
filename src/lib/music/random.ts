import type { MusicSearchHit } from './types';
import { searchYouTube } from './youtube';

const RANDOM_POOL = 8;

interface MoodRule {
  keys: string[];
  queries: string[];
  label: string;
}

const MOODS: MoodRule[] = [
  { keys: ['turkce pop', 'turkish pop', 'tr pop'], queries: ['türkçe pop official', 'yeni türkçe pop hit', 'türkçe pop 2024'], label: 'türkçe pop' },
  { keys: ['pop'], queries: ['pop hit official', 'best pop songs', 'yeni pop şarkı'], label: 'pop' },
  { keys: ['slow', 'yavas'], queries: ['slow şarkılar türkçe', 'slow pop official', 'akustik slow'], label: 'slow' },
  { keys: ['efkar', 'efkarli', 'huzun', 'huzunlu', 'uzgun', 'sad', 'depresif', 'melankoli'], queries: ['efkarlı şarkılar', 'hüzünlü türkçe şarkı', 'üzgün slow türkçe'], label: 'efkarlı' },
  { keys: ['arabesk'], queries: ['arabesk şarkılar', 'arabesk hit', 'klasik arabesk'], label: 'arabesk' },
  { keys: ['turkce rap', 'turkish rap'], queries: ['türkçe rap official', 'yeni türkçe rap', 'türkçe rap hit'], label: 'türkçe rap' },
  { keys: ['rap', 'hiphop', 'hip hop'], queries: ['rap official audio', 'hip hop hit', 'yeni rap şarkı'], label: 'rap' },
  { keys: ['rock'], queries: ['rock anthem official', 'klasik rock', 'türkçe rock'], label: 'rock' },
  { keys: ['metal'], queries: ['metal song official', 'heavy metal'], label: 'metal' },
  { keys: ['jazz'], queries: ['jazz standard', 'vocal jazz'], label: 'jazz' },
  { keys: ['klasik', 'classical'], queries: ['classical piano', 'orkestra klasik'], label: 'klasik' },
  { keys: ['lofi', 'lo fi', 'study'], queries: ['lofi hip hop mix', 'lofi beats'], label: 'lo-fi' },
  { keys: ['dance', 'elektro', 'edm', 'club', 'elektronik'], queries: ['dance pop hit', 'edm festival', 'club mix'], label: 'dance' },
  { keys: ['rnb', 'r b', 'soul'], queries: ['r&b official', 'soul song'], label: 'r&b' },
  { keys: ['akustik', 'acoustic'], queries: ['akustik şarkı', 'acoustic cover official'], label: 'akustik' },
  { keys: ['90lar', '90s', 'doksanlar'], queries: ['90lar türkçe pop', '90s hits'], label: '90lar' },
  { keys: ['2000ler', '2000s'], queries: ['2000ler türkçe pop', '2000s hits'], label: '2000ler' },
  { keys: ['yabanci', 'foreign', 'english', 'ingilizce'], queries: ['english pop hit official', 'viral english song'], label: 'yabancı' },
  { keys: ['remix'], queries: ['remix official', 'türkçe remix'], label: 'remix' },
  { keys: ['ask', 'askli', 'romantik', 'love', 'sevgili'], queries: ['aşk şarkıları türkçe', 'romantic song official'], label: 'romantik' },
  { keys: ['parti', 'party', 'eglence', 'hareketli', 'eğlence'], queries: ['hareketli şarkılar', 'party hits'], label: 'hareketli' },
  { keys: ['nostalji', 'nostaljik'], queries: ['nostaljik türkçe şarkı', 'eski hitler'], label: 'nostalji' },
  { keys: ['turku', 'folk', 'anadolu'], queries: ['türkü', 'anadolu rock'], label: 'türkü' },
  { keys: ['kpop', 'k pop'], queries: ['k-pop official', 'kpop hit'], label: 'k-pop' },
  { keys: ['latin', 'reggaeton'], queries: ['latin pop official', 'reggaeton hit'], label: 'latin' },
  { keys: ['trap'], queries: ['trap official', 'türkçe trap'], label: 'trap' },
  { keys: ['phonk'], queries: ['phonk mix', 'drift phonk'], label: 'phonk' },
  { keys: ['chill', 'rahat'], queries: ['chill pop', 'rahat şarkılar'], label: 'chill' },
  { keys: ['motivasyon', 'spor', 'gym', 'workout'], queries: ['workout mix', 'motivasyon şarkı'], label: 'motivasyon' },
  { keys: ['indie'], queries: ['indie pop official', 'indie rock'], label: 'indie' },
  { keys: ['house'], queries: ['house music mix', 'deep house'], label: 'house' },
];

const BARE_SEEDS = [
  'yeni çıkan şarkılar official',
  'türkçe pop hit official',
  'viral songs official',
  'akustik şarkı',
  '90lar türkçe pop',
  'türkçe rap official',
  'slow şarkılar türkçe',
  'dance pop hit',
  'rock anthem official',
  'r&b official audio',
  'yabancı pop hit',
  'arabesk hit',
];

function fold(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function matchMoods(mood: string): MoodRule[] {
  const folded = fold(mood);
  if (!folded) return [];
  const hits = MOODS.filter((rule) => rule.keys.some((key) => {
    const k = fold(key);
    if (!k) return false;
    return folded === k || (k.length >= 3 && folded.includes(k)) || (folded.length >= 4 && k.startsWith(folded));
  }));
  if (hits.length <= 1) return hits;
  const score = (rule: MoodRule) => Math.max(...rule.keys.map((k) => fold(k).length));
  const best = Math.max(...hits.map(score));
  return hits.filter((rule) => score(rule) === best);
}

export function expandRandomIntent(mood: string | null): { query: string; label: string } {
  if (!mood) {
    return { query: pick(BARE_SEEDS), label: 'rastgele' };
  }

  const matched = matchMoods(mood);
  if (matched.length) {
    const rule = pick(matched);
    return { query: pick(rule.queries), label: rule.label };
  }

  const cleaned = mood.replace(/\s+/g, ' ').trim();
  const extras = [`${cleaned} şarkı`, `${cleaned} official`, `${cleaned} mix`, cleaned];
  return { query: pick(extras), label: cleaned };
}

function pickHit(hits: MusicSearchHit[], exclude: Set<string>): MusicSearchHit | null {
  if (hits.length === 0) return null;
  const pool = hits.filter((h) => !exclude.has(h.videoId));
  return pick(pool.length ? pool : hits);
}

export async function pickRandomTrack(
  mood: string | null,
  exclude: Iterable<string> = [],
): Promise<{ hit: MusicSearchHit; label: string } | null> {
  const blocked = new Set(exclude);
  const attempts = mood ? 3 : 4;

  for (let i = 0; i < attempts; i++) {
    const { query, label } = expandRandomIntent(mood);
    const hits = await searchYouTube(query, RANDOM_POOL);
    const hit = pickHit(hits, blocked);
    if (hit) return { hit, label };
  }

  return null;
}
