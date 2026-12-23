// Seviye rozetleri: kullanıcının sesli odalarda geçirdiği toplam süreye göre.
// Kök hesap (sitenin sahibi) süreden bağımsız olarak en üstte, Başkomutan.
// İstemci ve sunucu ikisi de kullanır; veritabanına dokunmaz.

export type TierId = 'caylak' | 'bronz' | 'gumus' | 'altin' | 'platin' | 'elmas' | 'efsane';

export interface Tier {
  id: TierId;
  name: string;
  /** Bu seviyeye girmek için gereken saat. */
  hours: number;
  /** Ana renk (yazı, kenar). */
  color: string;
  /** Rozet gövdesi için iki renkli metal geçişi. */
  metal: [string, string];
}

export const TIERS: readonly Tier[] = [
  { id: 'caylak', name: 'Çaylak', hours: 0, color: '#94A3B8', metal: ['#CBD5E1', '#64748B'] },
  { id: 'bronz', name: 'Bronz', hours: 1, color: '#D08A4E', metal: ['#F0B27A', '#8C4A1C'] },
  { id: 'gumus', name: 'Gümüş', hours: 10, color: '#C7D2DC', metal: ['#F4F7FA', '#7D8B98'] },
  { id: 'altin', name: 'Altın', hours: 25, color: '#F5C542', metal: ['#FFE590', '#B07A10'] },
  { id: 'platin', name: 'Platin', hours: 50, color: '#5EEAD4', metal: ['#D5FFF7', '#2A9C8C'] },
  { id: 'elmas', name: 'Elmas', hours: 100, color: '#7DD3FC', metal: ['#E0F4FF', '#3B82C4'] },
  { id: 'efsane', name: 'Efsane', hours: 250, color: '#F472B6', metal: ['#FFD0EC', '#9D2C83'] },
];

export const COMMANDER_RANK = {
  name: 'Başkomutan',
  color: '#FFD24A',
} as const;

export function tierFor(hours: number): Tier {
  let found = TIERS[0];
  for (const tier of TIERS) if (hours >= tier.hours) found = tier;
  return found;
}

export function nextTier(hours: number): Tier | null {
  return TIERS.find((tier) => tier.hours > hours) ?? null;
}

export function hoursLabel(hours: number): string {
  // Aşağı yuvarlanır: 49,8 saat "50 sa" görünüp Platin sanılmasın.
  if (hours < 1) return `${hours > 0 ? Math.max(1, Math.ceil(hours * 60)) : 0} dk`;
  if (hours < 10) return `${(Math.floor(hours * 10) / 10).toFixed(1).replace('.', ',')} sa`;
  return `${Math.floor(hours)} sa`;
}

/** Sunucunun /api/stats/ranks yanıtı. */
export interface RanksPayload {
  /** userId → sesli odada geçirilen saat (bir ondalık). */
  hours: Record<string, number>;
  /** Kök hesabın bilinen tüm kimlikleri (Google uid, e-posta). */
  commanders: string[];
  updatedAt: number;
}
