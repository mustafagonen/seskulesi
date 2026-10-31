export type TileColor = 'yellow' | 'red' | 'black' | 'blue';

export interface Tile {
  id: string;
  fake: boolean; // true = sahte okey (fake joker)
  color: TileColor;
  n: number; // 1-13, 0 for fake okey
}

export const COLORS: TileColor[] = ['yellow', 'red', 'black', 'blue'];

export const COLOR_HEX: Record<TileColor, string> = {
  yellow: '#e6a800',
  red: '#cc2222',
  black: '#1a1a1a',
  blue: '#1a6fc4',
};

export const COLOR_TR: Record<TileColor, string> = {
  yellow: 'Sarı',
  red: 'Kırmızı',
  black: 'Siyah',
  blue: 'Mavi',
};

export function buildDeck(): Tile[] {
  const tiles: Tile[] = [];
  for (const copy of ['a', 'b'] as const) {
    for (const color of COLORS) {
      for (let n = 1; n <= 13; n++) {
        tiles.push({ id: `${color}-${n}-${copy}`, fake: false, color, n });
      }
    }
  }
  // 2 sahte okey (joker)
  tiles.push({ id: 'joker-a', fake: true, color: 'yellow', n: 0 });
  tiles.push({ id: 'joker-b', fake: true, color: 'yellow', n: 0 });
  return tiles; // 106 tiles total
}

export function shuffle<T>(list: T[]): T[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** İndikatörden sonraki sayı okeyin yüzüdür (13 → 1) */
export function okeyFace(indicator: Tile): { color: TileColor; n: number } {
  return { color: indicator.color, n: indicator.n === 13 ? 1 : indicator.n + 1 };
}

/** Bir taş okey mi? (gerçek okey = gösterge rengi + bir sonraki sayı) */
export function isWild(tile: Tile, okey: { color: TileColor; n: number }): boolean {
  return !tile.fake && tile.color === okey.color && tile.n === okey.n;
}

/** Taşın "yüzünü" hesapla (joker veya okey ise neyi temsil ettiğini) */
export function tileFace(tile: Tile, okey: { color: TileColor; n: number }) {
  if (tile.fake) return { color: okey.color, n: okey.n, wild: false };
  if (isWild(tile, okey)) return { color: okey.color, n: okey.n, wild: true };
  return { color: tile.color, n: tile.n, wild: false };
}

/** Taşın puan değeri */
export function tileValue(tile: Tile, okey: { color: TileColor; n: number }): number {
  if (isWild(tile, okey)) return 25; // gerçek okey = 25 puan
  return tile.fake ? okey.n : tile.n; // sahte okey = okey sayısı; normal taş = yüz değeri
}

export function nextNumber(n: number): number {
  return n === 13 ? 1 : n + 1;
}
