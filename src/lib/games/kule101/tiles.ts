export type TileColor = 'yellow' | 'red' | 'black' | 'blue';

export interface Tile {
  id: string;
  fake: boolean;
  color: TileColor;
  n: number;
}

export const COLORS: TileColor[] = ['yellow', 'red', 'black', 'blue'];
export const COLOR_HEX: Record<TileColor, string> = {
  yellow: '#D3BF22',
  red: '#B11C20',
  black: '#111111',
  blue: '#069EEA',
};

export function nextNumber(n: number) {
  return n === 13 ? 1 : n + 1;
}

export function buildDeck(): Tile[] {
  const tiles: Tile[] = [];
  for (const copy of ['a', 'b'] as const) {
    for (const color of COLORS) {
      for (let n = 1; n <= 13; n++) {
        tiles.push({ id: `${color}-${n}-${copy}`, fake: false, color, n });
      }
    }
  }
  tiles.push({ id: 'joker-a', fake: true, color: 'yellow', n: 0 });
  tiles.push({ id: 'joker-b', fake: true, color: 'yellow', n: 0 });
  return tiles;
}

export function shuffle<T>(list: T[], rand = Math.random): T[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export function okeyFace(indicator: Tile): { color: TileColor; n: number } {
  return { color: indicator.color, n: nextNumber(indicator.n) };
}

export function isWild(tile: Tile, okey: { color: TileColor; n: number }) {
  return !tile.fake && tile.color === okey.color && tile.n === okey.n;
}

export function tileFace(tile: Tile, okey: { color: TileColor; n: number }) {
  if (tile.fake) return { color: okey.color, n: okey.n, wild: false };
  if (isWild(tile, okey)) return { color: okey.color, n: okey.n, wild: true };
  return { color: tile.color, n: tile.n, wild: false };
}

/** 101 ceza: normal taş yüzü kadar, okey ve sahte okey okeyin sayısı kadar. */
export function tileValue(tile: Tile, okey: { color: TileColor; n: number }) {
  if (tile.fake || isWild(tile, okey)) return okey.n;
  return tile.n;
}

export function sameTile(a: Tile, b: Tile) {
  return a.id === b.id;
}
