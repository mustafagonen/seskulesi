import {
  BACK, BACK_LINE, BLACK, CARD_FONT, CROWN, CROWN_PATH, faceSpec, isRed, LABEL, PAPER, RED, SUIT_PATH, VH, VW,
} from './art';

const at = (b: { x: number; y: number; size: number }) => `translate(${b.x} ${b.y}) scale(${b.size / 100})`;

/** Kart yüzü (SVG): her boyutta keskin. */
export function CardFace({ label, suit, className }: { label: string; suit: number; className?: string }) {
  const f = faceSpec(label);
  return (
    <svg className={className} viewBox={`0 0 ${VW} ${VH}`} aria-hidden>
      <rect x="1.5" y="1.5" width={VW - 3} height={VH - 3} rx="17" fill={PAPER} stroke="#b9bcc4" strokeWidth="3" />
      <g fill={isRed(suit) ? RED : BLACK}>
        <text
          x={LABEL.x} y={LABEL.y} fontFamily={CARD_FONT} fontWeight={700} fontSize={LABEL.size}
          {...(f.labelWidth ? { textLength: f.labelWidth, lengthAdjust: 'spacingAndGlyphs' as const } : {})}
        >{label}</text>
        <path d={SUIT_PATH[suit]} transform={at(f.suit)} />
        <path d={SUIT_PATH[suit]} transform={at(f.big)} />
      </g>
      {f.crown && <path d={CROWN_PATH[label]} fill={CROWN} transform={`translate(${f.crown.x} ${f.crown.y}) scale(${f.crown.w / 100})`} />}
    </svg>
  );
}

export function CardBack({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${VW} ${VH}`} aria-hidden>
      <rect x="1.5" y="1.5" width={VW - 3} height={VH - 3} rx="17" fill={PAPER} stroke="#b9bcc4" strokeWidth="3" />
      <rect x="13" y="13" width={VW - 26} height={VH - 26} rx="10" fill={BACK} />
      <rect x="27" y="27" width={VW - 54} height={VH - 54} rx="6" fill="none" stroke={BACK_LINE} strokeWidth="3" />
      <path d={SUIT_PATH[0]} fill={BACK_LINE} transform={`translate(${VW / 2 - 40} ${VH / 2 - 42}) scale(.8)`} />
    </svg>
  );
}
