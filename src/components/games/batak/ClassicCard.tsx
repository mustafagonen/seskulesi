import type { ReactNode } from 'react';

/** Blackjack kodlaması: 0 = As … 12 = Papaz, takım 0 maça, 1 kupa, 2 karo, 3 sinek. */
const RED = '#d0121a';
const INK = '#1a1a1a';
const LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const L = 70;
const C = 120;
const R = 170;

/** Alt yarıdaki işaretler baş aşağı basılır. */
const PIPS: Record<number, [number, number][]> = {
  2: [[C, 78], [C, 258]],
  3: [[C, 78], [C, 168], [C, 258]],
  4: [[L, 78], [R, 78], [L, 258], [R, 258]],
  5: [[L, 78], [R, 78], [C, 168], [L, 258], [R, 258]],
  6: [[L, 72], [R, 72], [L, 168], [R, 168], [L, 264], [R, 264]],
  7: [[L, 68], [R, 68], [C, 112], [L, 168], [R, 168], [L, 268], [R, 268]],
  8: [[L, 66], [R, 66], [C, 108], [L, 156], [R, 156], [C, 228], [L, 270], [R, 270]],
  9: [[L, 62], [R, 62], [L, 112], [R, 112], [C, 168], [L, 224], [R, 224], [L, 274], [R, 274]],
  10: [[L, 58], [R, 58], [C, 96], [L, 128], [R, 128], [L, 208], [R, 208], [C, 240], [L, 278], [R, 278]],
};

function SuitShape({ suit }: { suit: number }) {
  if (suit === 1) {
    return <path d="M0 7.2C-5.2 1.2-12-2.2-12-8.2-12-13.4-7.6-16-4.2-13.2-2.2-11.4 0-8.2 0-8.2S2.2-11.4 4.2-13.2C7.6-16 12-13.4 12-8.2 12-2.2 5.2 1.2 0 7.2Z" />;
  }
  if (suit === 2) return <path d="M0-13 11 0 0 13-11 0Z" />;
  if (suit === 3) {
    return (
      <>
        <circle cx="0" cy="-6.2" r="5.4" />
        <circle cx="-5.6" cy="2.2" r="5.4" />
        <circle cx="5.6" cy="2.2" r="5.4" />
        <path d="M-2.1 3.2h4.2L3.4 13h-6.8z" />
      </>
    );
  }
  return <path d="M0-13c6.4 0 11 5.2 11 10.2 0 4.2-2.6 6.6-6.2 6.2L8.2 13H-8.2l3.4-9.6C-8.4 3.8-11 1.4-11-2.8-11-7.8-6.4-13 0-13z" />;
}

function Pip({ suit, x, y, scale = 1 }: { suit: number; x: number; y: number; scale?: number }) {
  const flip = y > 168;
  return (
    <g transform={`translate(${x} ${y}) rotate(${flip ? 180 : 0}) scale(${scale})`} fill={suit === 1 || suit === 2 ? RED : INK}>
      <SuitShape suit={suit} />
    </g>
  );
}

function Index({ suit, label, color }: { suit: number; label: string; color: string }) {
  const ten = label === '10';
  return (
    <g fill={color}>
      <text x="16" y="40" fontFamily="Georgia, 'Times New Roman', serif" fontSize={ten ? 26 : 32} fontWeight="700">{label}</text>
      <g transform={`translate(${ten ? 30 : 28} 58) scale(0.72)`}><SuitShape suit={suit} /></g>
      <g transform="rotate(180 120 168)">
        <text x="16" y="40" fontFamily="Georgia, 'Times New Roman', serif" fontSize={ten ? 26 : 32} fontWeight="700">{label}</text>
        <g transform={`translate(${ten ? 30 : 28} 58) scale(0.72)`}><SuitShape suit={suit} /></g>
      </g>
    </g>
  );
}

function Bust({ kind, cloth, trim, alt }: { kind: 'J' | 'Q' | 'K'; cloth: string; trim: string; alt: string }) {
  const crown = kind !== 'J';
  return (
    <g>
      {crown ? (
        <path d="M-16-34  -8-22 -0-34 8-22 16-34 14-16h-28z" fill={trim} stroke="#8a6416" strokeWidth="1" />
      ) : (
        <path d="M-18-30h36v8c0 8-8 12-18 12s-18-4-18-12z" fill={alt} />
      )}
      <path d={kind === 'Q' ? 'M-16-22c0-10 6-16 16-16s16 6 16 16v6h-32z' : 'M-12-20c2-12 22-12 24 0v4h-24z'} fill="#2a2118" />
      <ellipse cx="0" cy="-6" rx="13" ry="15" fill="#f3c7a2" />
      {kind === 'K' && <path d="M-12 4c2 8 22 8 24 0 2 10-4 16-12 16s-14-6-12-16z" fill="#d7b08a" />}
      <circle cx="-4" cy="-8" r="1.3" fill="#2a2118" />
      <circle cx="4" cy="-8" r="1.3" fill="#2a2118" />
      <path d="M-3 0q3 4 6 0" fill="none" stroke="#a15a48" strokeWidth="1.2" />
      <path d="M-28 8c8 16 48 16 56 0v34c-10 10-46 10-56 0z" fill={cloth} stroke={trim} strokeWidth="2" />
      <path d="M-6 10h12v32h-12z" fill={alt} />
      <path d="M18-8 34 22" stroke={trim} strokeWidth="3" />
      <path d="M30 6l8 4-8 3z" fill={trim} />
    </g>
  );
}

function Court({ suit, label }: { suit: number; label: 'J' | 'Q' | 'K' }) {
  const red = suit === 1 || suit === 2;
  const cloth = red ? '#b31224' : '#1b3f86';
  const alt = red ? '#1b3f86' : '#b31224';
  const trim = '#e2b53a';
  const color = red ? RED : INK;
  const figure = <Bust kind={label} cloth={cloth} trim={trim} alt={alt} />;
  return (
    <g>
      <rect x="56" y="50" width="128" height="236" rx="8" fill="#fbf6ea" stroke={trim} strokeWidth="3" />
      <g transform="translate(120 132)">{figure}</g>
      <g transform="translate(120 204) rotate(180)">{figure}</g>
      <Index suit={suit} label={label} color={color} />
    </g>
  );
}

export function ClassicCard({ c, back }: { c?: number; back?: boolean }) {
  if (back || c === undefined) {
    return (
      <div className="bj-card is-classic is-back">
        <span className="bt-classic-back" />
      </div>
    );
  }
  const rank = c % 13;
  const suit = Math.floor(c / 13);
  const red = suit === 1 || suit === 2;
  const label = LABELS[rank];
  const color = red ? RED : INK;
  let body: ReactNode;
  if (rank === 0) {
    body = (
      <>
        <Index suit={suit} label={label} color={color} />
        <Pip suit={suit} x={120} y={168} scale={3.15} />
      </>
    );
  } else if (rank >= 10) {
    body = <Court suit={suit} label={label as 'J' | 'Q' | 'K'} />;
  } else {
    body = (
      <>
        <Index suit={suit} label={label} color={color} />
        {PIPS[rank + 1].map(([x, y], i) => <Pip key={i} suit={suit} x={x} y={y} />)}
      </>
    );
  }
  return (
    <div className={`bj-card is-classic ${red ? 'red' : 'blk'}`}>
      <span className="bj-card-face">
        <svg className="bt-classic" viewBox="0 0 240 336" aria-hidden>
          <rect width="240" height="336" rx="16" fill="#fffefb" />
          <rect x="7" y="7" width="226" height="322" rx="12" fill="none" stroke="#efe6d4" strokeWidth="2" />
          {body}
        </svg>
      </span>
    </div>
  );
}
