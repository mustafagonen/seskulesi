'use client';

import type { Tile } from '@/lib/games/kule101/tiles';
import { KuleTile } from './KuleTile';

const FAN: Tile[] = [
  { id: 'pv-y', fake: false, color: 'yellow', n: 1 },
  { id: 'pv-r', fake: false, color: 'red', n: 13 },
  { id: 'pv-j', fake: true, color: 'yellow', n: 0 },
  { id: 'pv-b', fake: false, color: 'blue', n: 8 },
];

export function Kule101Preview({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span className={`k101-preview ${size}`} aria-hidden>
      <span className="k101-preview-glow" />
      <span className="k101-preview-felt">
        <span className="k101-preview-fan">
          {FAN.map((tile) => (
            <KuleTile key={tile.id} tile={tile} decorative />
          ))}
        </span>
      </span>
    </span>
  );
}
