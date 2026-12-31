// Seviye ve kademe: kullanıcının sesli odalarda geçirdiği toplam süreye göre.
// Her 100 dakika bir seviye kazandırır; kademe (Bronz, Altın, Platin…) sürenin
// ulaştığı eşiktir ve avatarın çerçevesini belirler.
// İstemci ve sunucu ikisi de kullanır; veritabanına dokunmaz.

export type TierId = 'caylak' | 'bronz' | 'gumus' | 'altin' | 'platin' | 'elmas' | 'efsane';

export interface Tier {
  id: TierId;
  name: string;
  /** Bu kademeye girmek için gereken dakika. */
  minutes: number;
  /** Ana renk (yazı, kenar). */
  color: string;
  /** Çerçeve ve rozet gövdesi için iki renkli metal geçişi. */
  metal: [string, string];
}

/** Bir seviye için gereken dakika. */
export const MINUTES_PER_LEVEL = 100;

// Eşikler: Gümüş 7., Altın 16., Platin 31., Elmas 61., Efsane 151. seviyenin başıdır.
export const TIERS: readonly Tier[] = [
  { id: 'caylak', name: 'Çaylak', minutes: 0, color: '#94A3B8', metal: ['#CBD5E1', '#64748B'] },
  { id: 'bronz', name: 'Bronz', minutes: 60, color: '#D08A4E', metal: ['#F0B27A', '#8C4A1C'] },
  { id: 'gumus', name: 'Gümüş', minutes: 600, color: '#C7D2DC', metal: ['#F4F7FA', '#7D8B98'] },
  { id: 'altin', name: 'Altın', minutes: 1500, color: '#F5C542', metal: ['#FFE590', '#B07A10'] },
  { id: 'platin', name: 'Platin', minutes: 3000, color: '#5EEAD4', metal: ['#D5FFF7', '#2A9C8C'] },
  { id: 'elmas', name: 'Elmas', minutes: 6000, color: '#7DD3FC', metal: ['#E0F4FF', '#3B82C4'] },
  { id: 'efsane', name: 'Efsane', minutes: 15000, color: '#F472B6', metal: ['#FFD0EC', '#9D2C83'] },
];

/** 0 dakika 1. seviyedir; her 100 dakikada bir artar. */
export function levelFor(minutes: number): number {
  return 1 + Math.floor(Math.max(0, minutes) / MINUTES_PER_LEVEL);
}

/** Bulunulan seviyenin ne kadarı doldu (0–1) ve sonrakine kaç dakika kaldı. */
export function levelProgress(minutes: number): { ratio: number; left: number } {
  const into = Math.max(0, minutes) % MINUTES_PER_LEVEL;
  return { ratio: into / MINUTES_PER_LEVEL, left: Math.ceil(MINUTES_PER_LEVEL - into) };
}

export function tierFor(minutes: number): Tier {
  let found = TIERS[0];
  for (const tier of TIERS) if (minutes >= tier.minutes) found = tier;
  return found;
}

export function nextTier(minutes: number): Tier | null {
  return TIERS.find((tier) => tier.minutes > minutes) ?? null;
}

/** "48 dk", "3 sa 20 dk", "52 sa" */
export function durationLabel(minutes: number): string {
  const total = Math.max(0, Math.floor(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} dk`;
  return m && h < 24 ? `${h} sa ${m} dk` : `${h} sa`;
}

/** Sunucunun /api/stats/ranks yanıtı. */
export interface RanksPayload {
  /** userId → sesli odada geçirilen dakika. */
  minutes: Record<string, number>;
  /** Aynı bilgi saat olarak: yayın anında açık kalmış eski sekmeler bunu okur. */
  hours: Record<string, number>;
  /** Kök hesabın bilinen tüm kimlikleri (Google uid, e-posta). */
  commanders: string[];
  updatedAt: number;
}
