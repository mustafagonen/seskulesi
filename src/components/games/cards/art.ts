/**
 * Bütün kart oyunlarının ortak kart tasarımı. Semboller yazı tipi karakteri değil çizimdir:
 * her cihazda aynı görünür (bazı telefonlar ♥ karakterini emojiye çevirir).
 *
 * Düzen (250×350): solda dar bir sütunda sayı ve altında küçük sembol, sağ altta tek büyük sembol.
 * Kartlar üst üste binince yalnızca sol sütun görünür; sayı bu yüzden hep o sütuna sığar.
 * suit: 0 ♠, 1 ♥, 2 ♦, 3 ♣.
 */
export const VW = 250;
export const VH = 350;
export const CARD_FONT = "Outfit, Inter, 'Segoe UI', Arial, sans-serif";
export const RED = '#c4161f';
export const BLACK = '#17191f';
export const PAPER = '#ffffff';
export const BACK = '#7c1828';
export const BACK_LINE = '#e3c27a';
export const isRed = (suit: number) => suit === 1 || suit === 2;

/** 100×100 kutuya çizilmiş semboller. */
export const SUIT_PATH = [
  'M50 5C61 25 92 42 92 63C92 76 82 84 71 84C63 84 57 80 54 74C55 84 59 91 67 95L33 95C41 91 45 84 46 74C43 80 37 84 29 84C18 84 8 76 8 63C8 42 39 25 50 5Z',
  'M50 93C20 68 6 52 6 33C6 18 17 9 29 9C39 9 46 15 50 23C54 15 61 9 71 9C83 9 94 18 94 33C94 52 80 68 50 93Z',
  'M50 4Q64 28 86 50Q64 72 50 96Q36 72 14 50Q36 28 50 4Z',
  'M50 5a21 21 0 1 1-.01 0ZM27 37a21 21 0 1 1-.01 0ZM73 37a21 21 0 1 1-.01 0ZM38 42h24v20h-24ZM46 50L54 50C54 78 58 90 68 95L32 95C42 90 46 78 46 50Z',
];

/** Resimli kartların tacı (100×60). Papaz 5, kız 3, vale 1 uçlu. */
export const CROWN_PATH: Record<string, string> = {
  K: 'M10 50L4 14L26 31L50 4L74 31L96 14L90 50ZM10 54h80v6h-80Z',
  Q: 'M14 50Q8 30 10 16L34 34L50 10L66 34L90 16Q92 30 86 50ZM14 54h72v6h-72Z',
  J: 'M20 50L20 34Q42 32 50 10Q58 32 80 34L80 50ZM20 54h60v6h-60Z',
};
export const CROWN = '#c79a3a';

export interface FaceSpec {
  label: string;
  /** "10" iki haneli: sütunu taşırmasın diye genişliği sabitlenir. */
  labelWidth?: number;
  suit: { x: number; y: number; size: number };
  big: { x: number; y: number; size: number };
  crown?: { x: number; y: number; w: number };
}
export const LABEL = { x: 15, y: 85, size: 92 };

export function faceSpec(label: string): FaceSpec {
  const court = label === 'J' || label === 'Q' || label === 'K';
  const size = label === 'A' ? 156 : court ? 122 : 136;
  const big = { x: VW - size - 18, y: VH - size - 20, size };
  return {
    label,
    labelWidth: label === '10' ? 82 : undefined,
    suit: { x: 18, y: 101, size: 56 },
    big,
    crown: court ? { x: big.x + size / 2 - 43, y: big.y - 62, w: 86 } : undefined,
  };
}
