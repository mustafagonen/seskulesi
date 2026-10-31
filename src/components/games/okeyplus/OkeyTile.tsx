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
  decorative?: boolean;
  deckCount?: number;
  onClick?: () => void;
  onPointerDown?: (e: React.PointerEvent) => void;
}

// Birebir fotoğraftaki 101 Okey Plus kabartmalı ve canlı renk paleti
const COLOR_CONFIG: Record<string, { color: string; bevel: string; dark: string }> = {
  yellow: { color: '#e67800', bevel: '#ffb54a', dark: '#7c3700' }, // Fotoğraftaki sıcak doygun kehribar 12
  red:    { color: '#d31212', bevel: '#ff5c5c', dark: '#750606' }, // Fotoğraftaki derin yakut kırmızısı
  blue:   { color: '#0078c6', bevel: '#4fc5ff', dark: '#004772' }, // Fotoğraftaki canlı okyanus mavisi
  black:  { color: '#18181b', bevel: '#5a5a62', dark: '#050505' }, // Derin parlak jet siyahı
};

export function OkeyTile({
  tile,
  indicator,
  selected,
  dim,
  ghost,
  small,
  decorative,
  deckCount,
  onClick,
  onPointerDown,
}: OkeyTileProps) {
  const okey = indicator ? okeyFace(indicator) : { color: 'yellow' as const, n: 1 };
  const face = tileFace(tile, okey);
  const isRealOkey = isWild(tile, okey) && !tile.fake;
  const isFakeOkey = tile.fake;
  const style = COLOR_CONFIG[face.color] || COLOR_CONFIG.black;
  const isHidden = tile.n === 0 && !tile.fake;
  const isDouble = typeof face.n === 'number' && face.n >= 10;

  return (
    <div
      className={[
        'op-tile',
        selected ? 'is-selected' : '',
        dim ? 'is-dim' : '',
        ghost ? 'is-ghost' : '',
        small ? 'is-small' : '',
        isRealOkey ? 'is-real-okey' : '',
        isFakeOkey ? 'is-fake-okey' : '',
        isHidden ? 'is-hidden-tile' : '',
        decorative ? 'is-decorative' : '',
      ].filter(Boolean).join(' ')}
      style={{
        '--tile-num-color': style.color,
        '--tile-num-bevel': style.bevel,
        '--tile-num-dark': style.dark,
      } as React.CSSProperties}
      onClick={onClick}
      onPointerDown={onPointerDown}
      role={onClick || onPointerDown ? 'button' : undefined}
      tabIndex={onClick || onPointerDown ? 0 : undefined}
    >
      {/* Kapalı Taş / Deste */}
      {isHidden ? (
        deckCount !== undefined ? (
          <div className="op-tile-face">
            <span className="op-tile-deck-num">{deckCount}</span>
            <div className="op-tile-dimple-crater">
              <span className="op-dimple-deck-dot" />
            </div>
          </div>
        ) : (
          <div className="op-tile-back-pattern" />
        )
      ) : isFakeOkey ? (
        /* Sahte Okey — 101 Okey Plus Yeşil Dört Yapraklı Yonca + Çukur Kalp/Yonca */
        <div className="op-tile-face">
          <div className="op-tile-clover-wrap">
            <svg viewBox="0 0 32 32" className="op-tile-clover-svg" aria-hidden>
              <g fill="#16a34a" stroke="#14532d" strokeWidth="0.8">
                <path d="M16 16 C12 8, 11 3, 16 3 C21 3, 20 8, 16 16 Z" />
                <path d="M16 16 C12 24, 11 29, 16 29 C21 29, 20 24, 16 16 Z" />
                <path d="M16 16 C8 12, 3 11, 3 16 C3 21, 8 20, 16 16 Z" />
                <path d="M16 16 C24 12, 29 11, 29 16 C29 21, 24 20, 16 16 Z" />
                <circle cx="16" cy="16" r="2.5" fill="#15803d" />
              </g>
            </svg>
          </div>
          <div className="op-tile-dimple-crater">
            <svg viewBox="0 0 24 24" className="op-dimple-icon-svg" aria-hidden>
              <path
                d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                fill="#16a34a"
              />
            </svg>
          </div>
        </div>
      ) : (
        /* Standart Taş — Fotoğraftaki gibi BÜYÜK KABARTMALI SAYI + ÇUKUR İÇİ KALP */
        <div className="op-tile-face">
          {isRealOkey && <span className="op-tile-star-badge">★</span>}
          <div className="op-tile-num-wrap">
            <span className={`op-tile-number ${isDouble ? 'is-double' : ''}`}>
              {face.n}
            </span>
          </div>
          {/* Fotoğraftaki derin dairesel çukur (crater) ve içindeki kalp */}
          <div className="op-tile-dimple-crater">
            <svg viewBox="0 0 24 24" className="op-dimple-icon-svg" aria-hidden>
              <path
                d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                fill={style.color}
              />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
