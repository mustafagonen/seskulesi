'use client';

import React from 'react';
import { isWild, okeyFace, tileFace, type Tile } from '@/lib/games/okeyplus/tiles';

interface OkeyTileProps {
  tile: Tile;
  indicator: Tile | null;
  selected?: boolean;
  dim?: boolean;
  ghost?: boolean;
  small?: boolean;
  /** Tıklanamaz, sadece görüntü (masadaki perler, gösterge). */
  decorative?: boolean;
  /** Masadaki bir pere işlenebilir. */
  playable?: boolean;
  /** Okey eldeyken yüzü değil arkası görünür. */
  closed?: boolean;
  /** Çift tıklanınca kısa süre yüzü açık. */
  peek?: boolean;
  fresh?: boolean;
  onClick?: () => void;
  onPointerDown?: (e: React.PointerEvent) => void;
}

const INK: Record<string, { ink: string; light: string }> = {
  yellow: { ink: '#e8860c', light: '#ffc65c' },
  red: { ink: '#d0161b', light: '#ff6b6b' },
  blue: { ink: '#0a74c9', light: '#59c3ff' },
  black: { ink: '#17171c', light: '#5d5d68' },
};

/**
 * Porselen 101 taşı. Boyut `font-size` ile ölçeklenir (1em = taş genişliği),
 * bu yüzden ıstakada, masada ve göstergede aynı taş farklı boyda kusursuz görünür.
 */
export function OkeyTile({ tile, indicator, selected, dim, ghost, small, decorative, playable, fresh, closed, peek, onClick, onPointerDown }: OkeyTileProps) {
  const okey = indicator ? okeyFace(indicator) : { color: 'yellow' as const, n: 1 };
  const face = tileFace(tile, okey);
  const hidden = !!closed || (tile.n === 0 && !tile.fake);
  const fake = tile.fake;
  const realOkey = isWild(tile, okey) && !fake;
  const ink = INK[face.color] ?? INK.black;
  const interactive = !!(onClick || onPointerDown) && !decorative;

  return (
    <div
      className={[
        'ok-tile',
        small ? 'is-small' : '',
        selected ? 'is-selected' : '',
        dim ? 'is-dim' : '',
        ghost ? 'is-ghost' : '',
        hidden && !closed ? 'is-hidden' : '',
        closed ? 'is-closed' : '',
        fake ? 'is-fake' : '',
        !hidden && !fake && String(face.n).length > 1 ? 'is-wide' : '',
        !hidden && realOkey ? 'is-okey' : '',
        playable && !closed ? 'is-playable' : '',
        fresh ? 'is-fresh' : '',
        interactive ? 'is-interactive' : '',
      ].filter(Boolean).join(' ')}
      title={playable ? 'İşlek taş' : undefined}
      style={{ '--ink': ink.ink, '--ink-light': ink.light } as React.CSSProperties}
      onClick={interactive ? onClick : undefined}
      onPointerDown={interactive ? onPointerDown : undefined}
    >
      {closed ? (
        <span className={`ok-flip ${peek ? 'is-open' : ''}`}>
          <span className="ok-flip-face ok-flip-back" aria-hidden />
          <span className="ok-flip-face ok-flip-front">
            <span className="ok-tile-star" aria-hidden>★</span>
            <span className="ok-tile-num">{face.n}</span>
            <span className="ok-tile-ring" />
          </span>
        </span>
      ) : hidden ? (
        <span className="ok-tile-back" aria-hidden />
      ) : fake ? (
        <>
          <svg className="ok-tile-clover" viewBox="0 0 32 32" aria-hidden>
            <g fill="#1fa855" stroke="#0e6a33" strokeWidth="0.9" strokeLinejoin="round">
              <path d="M16 16C12 8 11 3 16 3s4 5 0 13z" />
              <path d="M16 16c-4 8-5 13 0 13s4-5 0-13z" />
              <path d="M16 16C8 12 3 11 3 16s5 4 13 0z" />
              <path d="M16 16c8-4 13-5 13 0s-5 4-13 0z" />
            </g>
            <circle cx="16" cy="16" r="2.4" fill="#0e6a33" />
          </svg>
          <span className="ok-tile-ring" style={{ '--ink': '#1fa855', '--ink-light': '#6ee7a0' } as React.CSSProperties} />
        </>
      ) : (
        <>
          {realOkey && <span className="ok-tile-star" aria-hidden>★</span>}
          <span className="ok-tile-num">{face.n}</span>
          <span className="ok-tile-ring" />
        </>
      )}
    </div>
  );
}
