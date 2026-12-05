import { CLUB_BY_CODE } from '@/lib/games/linkup/data';

function ink(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#14110f' : '#ffffff';
}

/** Kulüp arması yerine kulüp renkleriyle çizilen rozet. */
export function Crest({ code, size = 'md', hidden }: { code: string; size?: 'sm' | 'md' | 'lg'; hidden?: boolean }) {
  const club = CLUB_BY_CODE.get(code);
  if (hidden || !club) {
    return <span className={`lu-crest ${size} is-hidden`}><b>?</b></span>;
  }
  const textColor = ink(club.c1);
  return (
    <span
      className={`lu-crest ${size}`}
      style={{ '--c1': club.c1, '--c2': club.c2, '--ink': textColor } as React.CSSProperties}
      title={club.name}
    >
      <b>{club.short}</b>
    </span>
  );
}
