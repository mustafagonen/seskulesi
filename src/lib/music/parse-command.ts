import type { MusicCommand } from './types';

const PREFIX = /^[!/]/;

const ALIASES: Record<string, MusicCommand['kind']> = {
  play: 'play',
  p: 'play',
  cal: 'play',
  'çal': 'play',
  oynat: 'play',
  search: 'search',
  ara: 'search',
  find: 'search',
  skip: 'skip',
  s: 'skip',
  gec: 'skip',
  'geç': 'skip',
  next: 'skip',
  stop: 'stop',
  dur: 'stop',
  clear: 'stop',
  temizle: 'stop',
  pause: 'pause',
  duraklat: 'pause',
  resume: 'resume',
  devam: 'resume',
  unpause: 'resume',
  queue: 'queue',
  q: 'queue',
  sira: 'queue',
  'sıra': 'queue',
  liste: 'queue',
  np: 'np',
  nowplaying: 'np',
  suanki: 'np',
  'şuanki': 'np',
  playing: 'np',
  remove: 'remove',
  rm: 'remove',
  cikar: 'remove',
  'çıkar': 'remove',
  help: 'help',
  yardim: 'help',
  'yardım': 'help',
  muzik: 'help',
  'müzik': 'help',
  commands: 'help',
  muteall: 'muteall',
  odasessiz: 'muteall',
  herkessessiz: 'muteall',
  unmuteall: 'unmuteall',
  odasesac: 'unmuteall',
  'odasesaç': 'unmuteall',
  herkesses: 'unmuteall',
  random: 'random',
  rastgele: 'random',
  karisik: 'random',
  'karışık': 'random',
  surprise: 'random',
};

function normalizeKey(word: string): string {
  return word.trim().toLowerCase();
}

/**
 * Sohbet satırını müzik komutuna çevirir. Komut değilse null döner —
 * böylece normal mesajlar hiç dokunulmadan gider.
 */
export function parseMusicCommand(raw: string): MusicCommand | null {
  const text = raw.trim();
  if (!PREFIX.test(text)) return null;

  const body = text.replace(PREFIX, '').trim();
  if (!body) return { kind: 'help' };

  const space = body.search(/\s+/);
  const verb = normalizeKey(space === -1 ? body : body.slice(0, space));
  const rest = space === -1 ? '' : body.slice(space).trim();
  const kind = ALIASES[verb];

  if (!kind) return { kind: 'unknown', raw: verb };

  if (kind === 'play') {
    if (!rest) return { kind: 'unknown', raw: 'play' };
    if (/^\d{1,2}$/.test(rest)) return { kind: 'playIndex', index: Number(rest) };
    return { kind: 'play', query: rest };
  }

  if (kind === 'search') {
    if (!rest) return { kind: 'unknown', raw: 'search' };
    return { kind: 'search', query: rest };
  }

  if (kind === 'remove') {
    const n = Number(rest);
    if (!Number.isInteger(n) || n < 1) return { kind: 'unknown', raw: 'remove' };
    return { kind: 'remove', index: n };
  }

  if (kind === 'random') {
    return { kind: 'random', mood: rest || null };
  }

  switch (kind) {
    case 'skip':
    case 'stop':
    case 'pause':
    case 'resume':
    case 'queue':
    case 'np':
    case 'help':
    case 'muteall':
    case 'unmuteall':
      return { kind };
    default:
      return { kind: 'unknown', raw: verb };
  }
}

export const MUSIC_HELP = [
  '**Müzik komutları** — arama YouTube ile aynıdır (Innertube).',
  '`!play <şarkı veya url>` · `!çal`  — çal / kuyruğa ekle',
  '`!random` · `!rastgele`  — rastgele şarkı; `!random slow` / `!random türkçe pop` havaya göre',
  '`!search <sorgu>` · `!ara`  — ilk 8 sonucu göster, sonra `!play 1`',
  '`!skip` · `!geç`  — sonraki parçaya geç',
  '`!pause` / `!resume` · `!duraklat` / `!devam`',
  '`!queue` · `!sıra`  — kuyruk',
  '`!np` · `!şuanki`  — şu an çalan',
  '`!remove 2` · `!çıkar`  — kuyruktan çıkar',
  '`!stop` · `!dur`  — durdur ve kuyruğu temizle',
  '`!muteall` / `!unmuteall`  — herkes için sessiz (yalnızca süper komutan)',
].join('\n');

/** Odada müzik yokken sağ alt ipucu */
export const MUSIC_HINT_IDLE = '!play şarkı adı';

/** Odada şarkı çalarken sağ alt komut listesi */
export const MUSIC_HINT_COMMANDS = [
  '!play şarkı adı',
  '!random  /  !random slow',
  '!search sorgu',
  '!skip',
  '!pause  /  !resume',
  '!queue',
  '!np',
  '!remove 2',
  '!stop',
] as const;

export const MUSIC_HINT_SUPER = '!muteall  /  !unmuteall';
