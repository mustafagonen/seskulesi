import type { CSSProperties } from 'react';
import { rankOf, suitOf } from '@/lib/games/blackjack/engine';
import { CardBack, CardFace } from '@/components/games/cards/CardArt';

const LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function PlayingCard({ c, back, delay = 0, flip, from }: {
  c?: number;
  back?: boolean;
  delay?: number;
  flip?: boolean;
  /** Kartın geldiği yöndeki (kunduz) uzaklık; masanın genişlik ve yükseklik yüzdesi. */
  from?: { x: number; y: number };
}) {
  const style = {
    '--d': `${delay}ms`,
    '--fx': `${from?.x ?? 0}cqw`,
    '--fy': `${from?.y ?? -10}cqh`,
  } as CSSProperties;
  const cls = `bj-card ${flip ? 'flip' : 'deal'}`;
  if (back || c === undefined) return <div className={cls} style={style}><CardBack className="bj-card-img" /></div>;
  return (
    <div className={cls} style={style}>
      {flip && <CardBack className="bj-card-img is-reverse" />}
      <CardFace className="bj-card-img" label={LABELS[rankOf(c)]} suit={suitOf(c)} />
    </div>
  );
}
