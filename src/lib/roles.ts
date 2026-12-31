import { TowerRole } from '@/types';

// Roller arası öncelik sırası (Daha yüksek sayı = daha yetkili)
const ROLE_PRIORITY: Record<TowerRole, number> = {
  'harbis': -1,
  'sefil': 0,
  'cadet': 1,
  'officer': 2,
  'commander': 3,
  'founder': 4,
  'general': 100,
};

/**
 * KÖK Süper Komutan (bootstrap).
 * Veritabanı okunamasa bile bu hesap her zaman yetkilidir; böylece sistem
 * ayarları sayfasına erişim hiçbir koşulda kilitlenmez. Ek süper komutanlar
 * veritabanından (`systemSettings/access`) yüklenir ve bu sayfadan yönetilir.
 */
export const SUPER_COMMANDER_EMAIL = (
  process.env.NEXT_PUBLIC_ROOT_COMMANDER_EMAIL || 'mustfgnn1907@gmail.com'
).trim().toLowerCase();

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

/** Veritabanından yüklenen ek süper komutanlar (kök hariç). */
let extraSuperCommanders: ReadonlySet<string> = new Set();
let registrySignature = '';

/**
 * Ek süper komutan listesini kayıt defterine yazar.
 * Sunucuda sistem ayarları yüklenince, istemcide oturum gelince çağrılır.
 * Aynı liste tekrar verilirse hiçbir şey yapmaz (idempotent).
 */
export function registerSuperCommanders(emails: readonly string[] | null | undefined): void {
  const normalized = Array.from(
    new Set((emails || []).map(normalizeEmail).filter(e => e && e !== SUPER_COMMANDER_EMAIL))
  ).sort();
  const signature = normalized.join('|');
  if (signature === registrySignature) return;
  registrySignature = signature;
  extraSuperCommanders = new Set(normalized);
}

/** Kök dahil, o an bilinen tüm süper komutan e-postaları. */
export function getSuperCommanderEmails(): string[] {
  return [SUPER_COMMANDER_EMAIL, ...extraSuperCommanders];
}

export function isRootCommander(email?: string | null): boolean {
  const e = normalizeEmail(email);
  return !!e && e === SUPER_COMMANDER_EMAIL;
}

export function isSuper(email?: string | null): boolean {
  const e = normalizeEmail(email);
  if (!e) return false;
  return e === SUPER_COMMANDER_EMAIL || extraSuperCommanders.has(e);
}

/**
 * Kullanıcının Premium olup olmadığını kontrol eder.
 * Süper Komutan otomatik olarak Premium'dur.
 */
export function isPremiumUser(email?: string | null, userIsPremium?: boolean): boolean {
  if (isSuper(email)) return true;
  return !!userIsPremium;
}

/**
 * Rol hiyerarşisini karşılaştırır.
 * actorRole, targetRole'u yönetebilir mi?
 */
export function canManage(actorRole: TowerRole, targetRole: TowerRole, actorEmail?: string | null): boolean {
  if (isSuper(actorEmail)) return true;
  
  // Sefil ve Harbiş gibi ceza rollerini herkes yönetemez (Sadece Officer+)
  if (ROLE_PRIORITY[actorRole] < 2) return false;

  // Hiyerarşi kontrolü: Aktörün rolü hedefin rolünden yüksek olmalı
  return ROLE_PRIORITY[actorRole] > ROLE_PRIORITY[targetRole];
}

/**
 * Bir aksiyon için yetki kontrolü yapar.
 */
export function hasPermission(role: TowerRole, action: 'manage' | 'kick' | 'punish' | 'create_garden' | 'create_room' | 'speak' | 'enter_room' | 'write_chat' | 'delete_messages', actorEmail?: string | null): boolean {
  if (isSuper(actorEmail)) return true;

  switch (action) {
    case 'manage':
    case 'punish':
    case 'kick':
      return ROLE_PRIORITY[role] >= 3; // Commander (3) ve Founder (4)
    case 'create_garden':
    case 'create_room':
    case 'delete_messages':
      return ROLE_PRIORITY[role] >= 2; // Officer ve üzeri
    case 'enter_room':
    case 'write_chat':
      return role !== 'harbis'; // Harbiş hariç herkes
    case 'speak':
      return role !== 'sefil' && role !== 'harbis'; // Sefil ve Harbiş hariç herkes
    default:
      return false;
  }
}

/**
 * Rol görünümlerini daha şık hale getirir.
 * email parametresi verilirse, Süper Komutan kontrolü yapar.
 */
export function getRoleLabel(role: TowerRole, email?: string | null): string {
  // Sitenin sahibinin rütbe adı hiçbir yerde yazılmaz; çağıran boş etiketi çizmez.
  if (isRootCommander(email)) return '';
  if (isSuper(email)) return 'GENERAL';
  
  switch (role) {
    case 'general': return 'General';
    case 'founder': return 'Founder';
    case 'commander': return 'Komutan';
    case 'officer': return 'Subay';
    case 'cadet': return 'Cadet';
    case 'sefil': return 'Sefil';
    case 'harbis': return 'Harbis';
    default: return 'Üye';
  }
}

/**
 * Rollerin renk kodlarını döndürür.
 * email parametresi verilirse, Süper Komutan kontrolü yapar.
 */
export function getRoleColor(role: TowerRole, email?: string | null): string {
  if (isRootCommander(email)) return '#FFD24A'; // Site sahibi: altın
  if (isSuper(email)) return '#22D3EE'; // Cyan / Diamond
  
  switch (role) {
    case 'general': return '#22D3EE';
    case 'founder': return '#F59E0B'; // Gold
    case 'commander': return '#A855F7'; // Purple
    case 'officer': return '#3B82F6'; // Blue
    case 'cadet': return '#94A3B8'; // Slate
    case 'sefil': return '#F87171'; // Light Red
    case 'harbis': return '#B91C1C'; // Dark Red
    default: return '#94A3B8';
  }
}
