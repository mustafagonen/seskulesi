'use client';

import { COLOR_HEX, isWild, okeyFace, type Tile } from '@/lib/games/kule101/tiles';

export function KuleTile({
  tile,
  indicator,
  selected,
  faceDown,
  small,
  stacked,
  dim,
  ghost,
  decorative,
  onClick,
  onPointerDown,
}: {
  tile?: Tile | null;
  indicator?: Tile | null;
  selected?: boolean;
  faceDown?: boolean;
  small?: boolean;
  stacked?: boolean;
  dim?: boolean;
  ghost?: boolean;
  decorative?: boolean;
  onClick?: () => void;
  onPointerDown?: (e: React.PointerEvent) => void;
}) {
  const okey = indicator ? okeyFace(indicator) : null;
  const wild = tile && okey ? isWild(tile, okey) : false;
  const interactive = Boolean(onClick || onPointerDown);
  const Tag = decorative || !interactive ? 'span' : 'button';
  const click = Tag === 'button'
    ? { type: 'button' as const, onClick, onPointerDown }
    : { onPointerDown };

  const cls = [
    'k101-tile',
    selected ? 'on' : '',
    wild ? 'wild' : '',
    tile?.fake ? 'fake' : '',
    small ? 'sm' : '',
    faceDown || !tile ? 'back' : '',
    stacked ? 'stack' : '',
    dim ? 'dim' : '',
    ghost ? 'ghost' : '',
  ].filter(Boolean).join(' ');

  if (faceDown || !tile) {
    return (
      <Tag className={cls} {...click}>
        <i />
      </Tag>
    );
  }

  return (
    <Tag className={cls} {...click}>
      {tile.fake ? (
        <span className="k101-fake">✦</span>
      ) : (
        <>
          <small style={{ color: COLOR_HEX[tile.color] }}>{tile.n}</small>
          <b style={{ color: COLOR_HEX[tile.color] }}>{tile.n}</b>
        </>
      )}
      {wild && <em>OKEY</em>}
    </Tag>
  );
}
