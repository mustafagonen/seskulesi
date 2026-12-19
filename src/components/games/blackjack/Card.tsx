import type { CSSProperties } from 'react';
import { rankOf, suitOf } from '@/lib/games/blackjack/engine';

const SUITS = ['♠', '♥', '♦', '♣'];
const LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const L = 28, C = 50, R = 72;
const PIPS: Record<number, [number, number][]> = {
  2: [[C, 18], [C, 82]],
  3: [[C, 18], [C, 50], [C, 82]],
  4: [[L, 18], [R, 18], [L, 82], [R, 82]],
  5: [[L, 18], [R, 18], [C, 50], [L, 82], [R, 82]],
  6: [[L, 18], [R, 18], [L, 50], [R, 50], [L, 82], [R, 82]],
  7: [[L, 18], [R, 18], [C, 34], [L, 50], [R, 50], [L, 82], [R, 82]],
  8: [[L, 18], [R, 18], [C, 34], [L, 50], [R, 50], [C, 66], [L, 82], [R, 82]],
  9: [[L, 18], [R, 18], [L, 39], [R, 39], [C, 50], [L, 61], [R, 61], [L, 82], [R, 82]],
  10: [[L, 18], [R, 18], [C, 29], [L, 39], [R, 39], [L, 61], [R, 61], [C, 71], [L, 82], [R, 82]],
};

export function PlayingCard({
  c,
  back,
  delay = 0,
  flip,
  from,
  dim,
}: {
  c?: number;
  back?: boolean;
  delay?: number;
  flip?: boolean;
  /** Kartın geldiği yöndeki (kunduz/krupiye) uzaklık; cqw biriminde. */
  from?: { x: number; y: number };
  dim?: boolean;
}) {
  const style = {
    '--d': `${delay}ms`,
    '--fx': `${from?.x ?? 0}cqw`,
    '--fy': `${from?.y ?? -6}cqw`,
  } as CSSProperties;
  const cls = `bj-card ${flip ? 'flip' : 'deal'} ${dim ? 'dim' : ''}`;
  if (back || c === undefined) {
    return <div className={`${cls} is-back`} style={style}><span className="bj-card-back" /></div>;
  }
  const rank = rankOf(c);
  const suit = SUITS[suitOf(c)];
  const red = suitOf(c) === 1 || suitOf(c) === 2;
  const label = LABELS[rank];
  const face = rank >= 10;
  return (
    <div className={`${cls} ${red ? 'red' : 'blk'}`} style={style}>
      {flip && <span className="bj-card-backface"><span className="bj-card-back" /></span>}
      <span className="bj-card-face">
        <span className="bj-idx tl"><b>{label}</b><i>{suit}</i></span>
        <span className="bj-idx br"><b>{label}</b><i>{suit}</i></span>
        {rank === 0 && <span className="bj-ace">{suit}</span>}
        {face && (
          <span className="bj-court">
            <em>{suit}</em>
            <b>{label}</b>
            <em className="flipv">{suit}</em>
          </span>
        )}
        {!face && rank > 0 && PIPS[rank + 1].map(([x, y], i) => (
          <span key={i} className={`bj-pip ${y > 50 ? 'down' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}>{suit}</span>
        ))}
      </span>
    </div>
  );
}
