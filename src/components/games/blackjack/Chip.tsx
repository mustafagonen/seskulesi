import type { CSSProperties } from 'react';
import { CHIPS } from '@/lib/games/blackjack/engine';

const COLORS: Record<number, [string, string]> = {
  10: ['#d9dde3', '#6b7a90'],
  50: ['#d22b2b', '#7d1010'],
  100: ['#1f9d55', '#0b5a2e'],
  500: ['#2a2a30', '#0b0b0e'],
  1000: ['#7b3fc4', '#40186f'],
  5000: ['#e8a317', '#8f5a00'],
  10000: ['#e0508f', '#861a4b'],
  25000: ['#159fb3', '#07505c'],
  50000: ['#fbe9b0', '#b07a1c'],
};

export const chipLabel = (v: number) => (v >= 1000 ? `${v / 1000}K` : String(v));

export function Chip({ v, size, onClick, disabled, title }: { v: number; size?: string; onClick?: () => void; disabled?: boolean; title?: string }) {
  const [a, b] = COLORS[v] ?? COLORS[10];
  const style = { '--chip-a': a, '--chip-b': b, '--ink': v === 10 || v === 50000 ? '#1d2430' : '#fff', ...(size ? { '--chip-s': size } : {}) } as CSSProperties;
  const inner = (
    <>
      <span className="bj-chip-edge" />
      <span className="bj-chip-face"><b>{chipLabel(v)}</b></span>
    </>
  );
  if (onClick) {
    return <button type="button" className="bj-chip btn" style={style} onClick={onClick} disabled={disabled} title={title} aria-label={`${v.toLocaleString('tr-TR')} fiş`}>{inner}</button>;
  }
  return <span className="bj-chip" style={style}>{inner}</span>;
}

/** Tutarı fiş yığınlarına böler (en iri fişlerden başlayarak). */
export function breakdown(amount: number): { v: number; n: number }[] {
  const out: { v: number; n: number }[] = [];
  let rest = amount;
  for (const v of [...CHIPS].reverse()) {
    const n = Math.floor(rest / v);
    if (n > 0) { out.push({ v, n }); rest -= n * v; }
  }
  return out;
}

export function ChipStack({ amount, size }: { amount: number; size?: string }) {
  if (amount <= 0) return null;
  const stacks = breakdown(amount).slice(0, 3);
  return (
    <span className="bj-stack" style={size ? ({ '--chip-s': size } as CSSProperties) : undefined}>
      {stacks.map(({ v, n }) => (
        <span key={v} className="bj-stack-col">
          {Array.from({ length: Math.min(n, 8) }, (_, i) => (
            <span key={i} className="bj-stack-chip" style={{ bottom: `calc(var(--chip-s, calc(var(--u) * 3.2)) * 0.13 * ${i})` }}>
              <Chip v={v} />
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
