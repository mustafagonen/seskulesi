import type { BotLevel, LinkupMode, LinkupState } from './types';

/** Tarayıcıda da kullanılan sabitler (oyuncu veri setini içe aktarmaz). */
export const WIN_ROUNDS = 3;
export const MAX_ROUNDS = 12;
export const ROUND_MS: Record<LinkupMode, number> = { classic: 30_000, career: 45_000, country: 30_000, reverse: 40_000 };
export const ROUND_END_MS = 4_500;
export const LOCK_MS = 2_500;
export const CAREER_STEP_MS = 5_000;
export const MODE_NAMES: Record<LinkupMode, string> = {
  classic: 'Klasik',
  career: 'Kariyer Yolu',
  country: 'Takım + Ülke',
  reverse: 'Ters',
};
export const BOT_NAMES: Record<BotLevel, string> = { 1: 'Çaylak Bot', 2: 'Taktik Bot', 3: 'Hoca Bot' };

/** Eski kayıtlarda eksik alanları tamamlar. */
export function normalizeState(raw: LinkupState): LinkupState {
  return { ...raw, lockUntil: raw.lockUntil ?? [0, 0], wrong: raw.wrong ?? [0, 0], used: raw.used ?? [], plan: raw.plan ?? null };
}
