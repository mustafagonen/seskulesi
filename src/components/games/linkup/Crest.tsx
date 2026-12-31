import { CLUB_BY_CODE } from '@/lib/games/linkup/data';

const SHIELD = 'M50 3C66 12 82 14 95 14V62C95 88 74 104 50 113C26 104 5 88 5 62V14C18 14 34 12 50 3Z';
/** İkinci rengin kalkandaki yeri: yarım, orta şerit ya da çapraz bant. */
const PATTERNS = [
  'M50 3C66 12 82 14 95 14V62C95 88 74 104 50 113Z',
  'M34 9.5C40 7.5 45 6 50 3C55 6 60 7.5 66 9.5V106C61 109 56 111 50 113C44 111 39 109 34 106Z',
  'M5 14C12 14 19 13.4 26 12L94.5 68C92.5 79 86 88 78 96L5 34Z',
];

/** Kalkan: kulüp renkleri, ortada koyu bant üzerinde kısa ad. Yazı hangi renkte olursa olsun okunur. */
function Shield({ c1, c2, pattern, label, size, title }: { c1: string; c2: string; pattern: number; label: string; size: string; title?: string }) {
  return (
    <svg className={`lu-crest ${size}`} viewBox="0 0 100 116" role="img" aria-label={title ?? label}>
      {title && <title>{title}</title>}
      <path d={SHIELD} fill={c1} />
      <path d={PATTERNS[pattern]} fill={c2} />
      <path d="M50 3C66 12 82 14 95 14V40C70 50 30 50 5 40V14C18 14 34 12 50 3Z" fill="#fff" opacity=".16" />
      <path d={SHIELD} fill="none" stroke="#0b1119" strokeWidth="6.5" />
      <path d={SHIELD} fill="none" stroke="#f3c95f" strokeWidth="3.6" />
      <rect x="2" y="42" width="96" height="31" rx="5" fill="#0d141d" stroke="#f3c95f" strokeWidth="2.2" />
      <text x="50" y="65.5" textAnchor="middle" fontFamily="Outfit, Inter, sans-serif" fontWeight="800" fontSize={label.length > 3 ? 20 : 24} letterSpacing=".6" fill="#fff">{label}</text>
    </svg>
  );
}

/** Kulüp arması yerine kulüp renkleriyle çizilen kalkan. */
export function Crest({ code, size = 'md', hidden }: { code: string; size?: 'sm' | 'md' | 'lg'; hidden?: boolean }) {
  const club = CLUB_BY_CODE.get(code);
  if (hidden || !club) {
    return (
      <svg className={`lu-crest ${size} is-hidden`} viewBox="0 0 100 116" role="img" aria-label="Gizli kulüp">
        <path d={SHIELD} />
        <text x="50" y="76" textAnchor="middle" fontFamily="Outfit, Inter, sans-serif" fontWeight="800" fontSize="50">?</text>
      </svg>
    );
  }
  // Desen kulübe göre sabittir: aynı kulüp her yerde aynı görünür.
  const pattern = [...code].reduce((n, ch) => n + ch.charCodeAt(0), 0) % PATTERNS.length;
  return <Shield c1={club.c1} c2={club.c2} pattern={pattern} label={club.short} size={size} title={club.name} />;
}

/** Ülke kalkanı: altın zemin, ülkenin ilk üç harfi. */
export function CountryCrest({ country }: { country: string }) {
  return <Shield c1="#1f6fae" c2="#e8b84e" pattern={2} label={country.replace(/[^\p{L}]/gu, '').slice(0, 3).toLocaleUpperCase('tr')} size="lg" title={country} />;
}
