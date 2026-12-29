/**
 * Poker ve batak masalarının ekran düzeni. Aynı hesap hem three.js sahnesinde (masa, kartlar) hem de
 * HTML arayüzünde (plakalar, bahis paneli) kullanılır; böylece hiçbir boyutta birbirlerinin üstüne binmezler.
 *
 * Boyut oyunun kendi alanıdır, pencere değil: sohbet paneli açıkken alan pencereden çok daha dardır.
 */
export interface Rect { x: number; y: number; w: number; h: number }
export interface TableLayout {
  w: number;
  h: number;
  /** Dar/dikey alan: bahis paneli elin altında tam genişlikte durur. */
  stack: boolean;
  /** Arayüz ölçeği (1 = 16px). */
  k: number;
  /** Masanın (kol dayama dahil) sığacağı alan. */
  table: Rect;
  /** Eldeki kartların yüksekliği, alt kenarı, ortası ve kullanabileceği genişlik. */
  hand: { h: number; bottom: number; cx: number; w: number };
  plate: { w: number; h: number };
  /** Bahis paneli genişliği ve onun için ayrılan yükseklik (poker). */
  bar: { w: number; h: number };
  /** Kendi plakamın alt boşluğu. */
  meBottom: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const HEADER = 54;
const M = 12;

export function tableLayout(game: 'poker' | 'batak', w: number, h: number): TableLayout {
  const stack = w / h < 1;
  const k = stack ? clamp(Math.min(w / 430, h / 700), 0.78, 1.5) : clamp(Math.min(w / 1150, h / 600), 0.72, 1.6);
  const plate = { /* CSS'teki en büyük plaka genişliğiyle aynı */ w: (stack ? 124 : 161) * k, h: 46 * k };
  const side = stack ? plate.w * 0.34 : plate.w * 0.76;
  // Dikey ekranda uzun kenar boldur: masa biraz aşağı iner, arkasındaki kurpiyere yer açılır.
  const top = HEADER + plate.h + 20 * k + (stack ? clamp(h - w * 1.75, 0, 58 * k) : 0);
  const rect = (bottom: number): Rect => ({ x: side, y: top, w: Math.max(80, w - side * 2), h: Math.max(80, bottom - top) });

  if (game === 'poker') {
    const handH = stack ? clamp(h * 0.15, 78, 190) : clamp(h * 0.25, 84, 260);
    const handW = (handH / 1.4) * 1.8;
    if (stack) {
      const bar = { w: w - M, h: 152 * k };
      const bottom = bar.h + 14;
      return {
        w, h, stack, k, plate, bar, meBottom: bottom,
        hand: { h: handH, bottom, cx: Math.max(w / 2, plate.w + M + handW / 2), w: handW },
        table: rect(h - bottom - handH * 0.86),
      };
    }
    const bar = { w: Math.min(480 * k, w - plate.w - handW - M * 4), h: 108 * k };
    return {
      w, h, stack, k, plate, bar, meBottom: M,
      hand: { h: handH, bottom: M, cx: Math.min(w / 2, w - M * 2 - bar.w - handW / 2), w: handW },
      table: rect(h - M - handH * 0.86),
    };
  }

  const handH = stack ? clamp(h * 0.16, 84, 200) : clamp(h * 0.25, 84, 250);
  return {
    w, h, stack, k, plate, bar: { w: 0, h: 0 },
    meBottom: stack ? handH + M + 8 : M,
    hand: { h: handH, bottom: M, cx: w / 2, w: stack ? w - M * 2 : w - (plate.w + M * 2) * 2 },
    table: rect(stack ? h - handH - M * 2 - plate.h : h - M - handH * 0.9),
  };
}

/** Arayüzün okuduğu CSS değişkenleri. */
export function layoutVars(l: TableLayout | null): Record<string, string> {
  if (!l) return {};
  return {
    '--k': String(l.k),
    '--hand-top': `${l.hand.bottom + l.hand.h}px`,
    '--hand-cx': `${l.hand.cx}px`,
    '--bar-w': `${l.bar.w}px`,
    '--me-bottom': `${l.meBottom}px`,
    '--plate-w': `${l.plate.w}px`,
  };
}
