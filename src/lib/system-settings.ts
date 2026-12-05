/**
 * Sistem Ayarları — tek kaynak.
 *
 * Projenin çalışma zamanı yapılandırması (LiveKit bağlantısı, süper komutan
 * listesi, e-posta sağlayıcısı) artık Firestore'daki `systemSettings`
 * koleksiyonundan okunur ve `/settings/livekit` sayfasından yönetilir.
 *
 *  - Yalnızca SUNUCU tarafında kullanılır (firebase-admin). İstemciye asla
 *    gizli anahtar sızdırılmaz; istemci için maskelenmiş "draft" üretilir.
 *  - Veritabanında kayıt yoksa ortam değişkenleri (env) yedek olarak kullanılır;
 *    böylece eski kurulumlar ilk kayıt yapılana kadar bozulmadan çalışır.
 *  - Kısa süreli bellek içi önbellek (TTL) her istekte Firestore'a gidilmesini
 *    önler; kayıt sonrası önbellek anında temizlenir.
 *  - Her değişiklik `systemSettingsAudit` koleksiyonuna işlenir (kim, ne zaman,
 *    hangi alanlar).
 */
import { adminDb, adminInitError } from '@/lib/firebase-admin';
import { registerSuperCommanders, normalizeEmail, SUPER_COMMANDER_EMAIL } from '@/lib/roles';

export const SETTINGS_COLLECTION = 'systemSettings';
export const AUDIT_COLLECTION = 'systemSettingsAudit';

/** Önbellek ömrü. Ayarlar seyrek değişir; her oturum isteğinde okumak kotayı yer. */
const CACHE_TTL_MS = 10 * 60_000;

// ─── Tipler ────────────────────────────────────────────────────────────────

export interface LiveKitSettings {
  url: string;
  apiKey: string;
  apiSecret: string;
}

export interface AccessSettings {
  /** Kök komutan hariç ek süper komutan e-postaları (küçük harf, benzersiz). */
  superCommanderEmails: string[];
}

export interface MailSettings {
  /** Resend API anahtarı. Boşsa OTP kodu yalnızca sunucu günlüğüne yazılır (geliştirme modu). */
  resendApiKey: string;
  fromName: string;
  fromAddress: string;
}

export interface SettingsSections {
  livekit: LiveKitSettings;
  access: AccessSettings;
  mail: MailSettings;
}

export type SectionKey = keyof SettingsSections;
export const SECTION_KEYS: SectionKey[] = ['livekit', 'access', 'mail'];

export type SettingsSource = 'database' | 'environment' | 'empty';

export interface SectionMeta {
  source: SettingsSource;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface SectionRecord<K extends SectionKey> extends SectionMeta {
  data: SettingsSections[K];
}

export interface AuditEntry {
  id: string;
  section: SectionKey;
  actorEmail: string;
  at: string;
  changedFields: string[];
  summary: string;
}

export class SettingsValidationError extends Error {
  readonly field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.name = 'SettingsValidationError';
    this.field = field;
  }
}

/** Bölüm nesnesini alan-bazlı gezebilmek için tip gevşetme yardımcısı. */
const asRecord = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;

// ─── Ortam yedekleri ───────────────────────────────────────────────────────

function envFallback<K extends SectionKey>(key: K): SettingsSections[K] {
  switch (key) {
    case 'livekit':
      return {
        url: (process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL || '').trim(),
        apiKey: (process.env.LIVEKIT_API_KEY || '').trim(),
        apiSecret: (process.env.LIVEKIT_API_SECRET || '').trim(),
      } as SettingsSections[K];
    case 'access':
      return {
        superCommanderEmails: (process.env.SUPER_COMMANDER_EMAILS || '')
          .split(/[,;\s]+/)
          .map(normalizeEmail)
          .filter(e => e && e !== SUPER_COMMANDER_EMAIL),
      } as SettingsSections[K];
    case 'mail':
      return {
        resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
        fromName: (process.env.MAIL_FROM_NAME || 'Ses Kulesi').trim(),
        fromAddress: (process.env.MAIL_FROM_ADDRESS || 'noreply@seskulesi.com').trim(),
      } as SettingsSections[K];
  }
}

function isEmptySection<K extends SectionKey>(key: K, data: SettingsSections[K]): boolean {
  switch (key) {
    case 'livekit': {
      const d = data as LiveKitSettings;
      return !d.url && !d.apiKey && !d.apiSecret;
    }
    case 'access':
      return (data as AccessSettings).superCommanderEmails.length === 0;
    case 'mail':
      return !(data as MailSettings).resendApiKey;
  }
}

// ─── Doğrulama ─────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateLiveKit(input: Partial<LiveKitSettings>): LiveKitSettings {
  const url = (input.url || '').trim();
  const apiKey = (input.apiKey || '').trim();
  const apiSecret = (input.apiSecret || '').trim();

  if (!url) throw new SettingsValidationError('LiveKit URL zorunludur.', 'url');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SettingsValidationError('LiveKit URL geçerli bir adres değil.', 'url');
  }
  if (!['wss:', 'ws:', 'https:', 'http:'].includes(parsed.protocol)) {
    throw new SettingsValidationError('LiveKit URL wss://, ws://, https:// veya http:// ile başlamalıdır.', 'url');
  }
  if (!apiKey) throw new SettingsValidationError('LiveKit API Key zorunludur.', 'apiKey');
  if (!apiSecret) throw new SettingsValidationError('LiveKit API Secret zorunludur.', 'apiSecret');
  if (apiSecret.length < 16) throw new SettingsValidationError('LiveKit API Secret çok kısa görünüyor.', 'apiSecret');

  return { url, apiKey, apiSecret };
}

export function validateAccess(input: Partial<AccessSettings>): AccessSettings {
  const raw = Array.isArray(input.superCommanderEmails) ? input.superCommanderEmails : [];
  if (raw.length > 50) throw new SettingsValidationError('En fazla 50 ek süper komutan tanımlanabilir.', 'superCommanderEmails');

  const seen = new Set<string>();
  const emails: string[] = [];
  for (const item of raw) {
    const e = normalizeEmail(String(item));
    if (!e) continue;
    if (!EMAIL_RE.test(e)) throw new SettingsValidationError(`Geçersiz e-posta: ${e}`, 'superCommanderEmails');
    if (e === SUPER_COMMANDER_EMAIL) continue; // kök zaten her zaman yetkili
    if (seen.has(e)) continue;
    seen.add(e);
    emails.push(e);
  }
  return { superCommanderEmails: emails };
}

export function validateMail(input: Partial<MailSettings>): MailSettings {
  const resendApiKey = (input.resendApiKey || '').trim();
  const fromName = (input.fromName || '').trim();
  const fromAddress = normalizeEmail(input.fromAddress);

  if (!fromName) throw new SettingsValidationError('Gönderen adı zorunludur.', 'fromName');
  if (fromName.length > 60) throw new SettingsValidationError('Gönderen adı en fazla 60 karakter olabilir.', 'fromName');
  if (!fromAddress || !EMAIL_RE.test(fromAddress)) {
    throw new SettingsValidationError('Gönderen e-posta adresi geçerli değil.', 'fromAddress');
  }
  if (resendApiKey && !/^re_[A-Za-z0-9_-]{8,}$/.test(resendApiKey)) {
    throw new SettingsValidationError('Resend API anahtarı "re_" ile başlamalıdır.', 'resendApiKey');
  }
  return { resendApiKey, fromName, fromAddress };
}

function validateSection<K extends SectionKey>(key: K, input: Partial<SettingsSections[K]>): SettingsSections[K] {
  switch (key) {
    case 'livekit': return validateLiveKit(input as Partial<LiveKitSettings>) as SettingsSections[K];
    case 'access': return validateAccess(input as Partial<AccessSettings>) as SettingsSections[K];
    case 'mail': return validateMail(input as Partial<MailSettings>) as SettingsSections[K];
  }
}

// ─── Okuma (önbellekli) ────────────────────────────────────────────────────

interface CacheEntry<K extends SectionKey> {
  record: SectionRecord<K>;
  expires: number;
}

const cache = new Map<SectionKey, CacheEntry<SectionKey>>();

/** Son Firestore (Admin SDK) hatası — konsolda gerçek bağlantı durumunu göstermek için. */
let lastAdminError: string | null = null;

/** gRPC/OpenSSL hatalarını yöneticinin anlayacağı dile çevirir. */
export function describeAdminError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/DECODER routines|unsupported|PEM|private key|Getting metadata from plugin/i.test(msg)) {
    return 'FIREBASE_PRIVATE_KEY geçersiz (PEM çözülemedi). Netlify\'daki değeri tırnaksız, "-----BEGIN PRIVATE KEY-----" ile başlayan ve satır sonları \\n ile yazılmış şekilde yeniden girin.';
  }
  if (/invalid_grant|invalid JWT|Invalid JWT Signature/i.test(msg)) {
    return 'Servis hesabı reddedildi: anahtar silinmiş/iptal edilmiş olabilir veya sunucu saati kaymış. Firebase Console → Service accounts\'tan yeni anahtar üretin.';
  }
  if (/PERMISSION_DENIED|permission/i.test(msg)) {
    return 'Servis hesabının Firestore yetkisi yok (PERMISSION_DENIED). Hesaba "Cloud Datastore User" veya Editor rolü verin.';
  }
  if (/UNAUTHENTICATED/i.test(msg)) {
    return 'Firestore kimlik doğrulaması başarısız (UNAUTHENTICATED). FIREBASE_CLIENT_EMAIL ve FIREBASE_PRIVATE_KEY aynı servis hesabına ait olmalı.';
  }
  return msg.length > 240 ? `${msg.slice(0, 240)}…` : msg;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const maybe = value as { toDate?: () => Date };
  if (typeof maybe.toDate === 'function') return maybe.toDate().toISOString();
  return null;
}

function pickSectionFields<K extends SectionKey>(key: K, raw: Record<string, unknown>): Partial<SettingsSections[K]> {
  const fallback = asRecord(envFallback(key));
  const out: Record<string, unknown> = {};
  for (const field of Object.keys(fallback)) {
    if (field in raw) out[field] = raw[field];
  }
  return out as Partial<SettingsSections[K]>;
}

/**
 * Bir ayar bölümünü döndürür: önce önbellek, sonra Firestore, en son env.
 * `access` bölümü okunduğunda süper komutan kayıt defteri de güncellenir.
 */
export async function readSection<K extends SectionKey>(key: K, opts?: { fresh?: boolean }): Promise<SectionRecord<K>> {
  const now = Date.now();
  const cached = cache.get(key) as CacheEntry<K> | undefined;
  if (!opts?.fresh && cached && cached.expires > now) {
    if (key === 'access') registerSuperCommanders((cached.record.data as AccessSettings).superCommanderEmails);
    return cached.record;
  }

  let record: SectionRecord<K>;
  const fallback = envFallback(key);

  if (adminDb) {
    try {
      const snap = await adminDb.collection(SETTINGS_COLLECTION).doc(key).get();
      lastAdminError = null; // okuma başarılı → bağlantı sağlıklı
      if (snap.exists) {
        const raw = (snap.data() || {}) as Record<string, unknown>;
        let data = { ...fallback, ...pickSectionFields(key, raw) } as SettingsSections[K];
        if (key === 'access') {
          // Elle düzenlenmiş bir belgeye karşı savunma: normalize et, kökü ve tekrarları at.
          const list = Array.isArray((data as AccessSettings).superCommanderEmails) ? (data as AccessSettings).superCommanderEmails : [];
          const emails = Array.from(new Set(list.map(e => normalizeEmail(String(e))).filter(e => e && e !== SUPER_COMMANDER_EMAIL)));
          data = { superCommanderEmails: emails } as SettingsSections[K];
        }
        record = {
          data,
          source: 'database',
          updatedAt: toIso(raw.updatedAt),
          updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : null,
        };
      } else {
        record = {
          data: fallback,
          source: isEmptySection(key, fallback) ? 'empty' : 'environment',
          updatedAt: null,
          updatedBy: null,
        };
      }
    } catch (err) {
      lastAdminError = describeAdminError(err);
      if (cached?.record.source === 'database') {
        cache.set(key, { record: cached.record, expires: now + CACHE_TTL_MS });
        if (key === 'access') registerSuperCommanders((cached.record.data as AccessSettings).superCommanderEmails);
        return cached.record;
      }
      console.error(`[systemSettings] "${key}" okunamadı, env yedeğine düşülüyor:`, err);
      record = {
        data: fallback,
        source: isEmptySection(key, fallback) ? 'empty' : 'environment',
        updatedAt: null,
        updatedBy: null,
      };
      cache.set(key, { record, expires: now + 60_000 });
      if (key === 'access') registerSuperCommanders((record.data as AccessSettings).superCommanderEmails);
      return record;
    }
  } else {
    record = {
      data: fallback,
      source: isEmptySection(key, fallback) ? 'empty' : 'environment',
      updatedAt: null,
      updatedBy: null,
    };
  }

  if (key === 'access') registerSuperCommanders((record.data as AccessSettings).superCommanderEmails);
  cache.set(key, { record, expires: now + CACHE_TTL_MS });
  return record;
}

export function invalidateSettingsCache(key?: SectionKey): void {
  if (key) cache.delete(key);
  else cache.clear();
}

// Kısayollar — uygulama kodu bunları kullanır
export async function getLiveKitSettings(): Promise<LiveKitSettings> {
  const { data } = await readSection('livekit');
  return validateLiveKit(data); // eksikse anlaşılır hata fırlatır
}

export async function getAccessSettings(): Promise<AccessSettings> {
  return (await readSection('access')).data;
}

/** Kök dahil tüm süper komutanlar; kayıt defterini de tazeler. */
export async function loadSuperCommanders(): Promise<string[]> {
  const { superCommanderEmails } = await getAccessSettings();
  return [SUPER_COMMANDER_EMAIL, ...superCommanderEmails];
}

export async function getMailSettings(): Promise<MailSettings> {
  return (await readSection('mail')).data;
}

// ─── Yazma + denetim günlüğü ───────────────────────────────────────────────

function diffFields(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const fields = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changed: string[] = [];
  for (const f of fields) {
    if (JSON.stringify(before[f] ?? null) !== JSON.stringify(after[f] ?? null)) changed.push(f);
  }
  return changed;
}

function summarize<K extends SectionKey>(key: K, changed: string[], after: SettingsSections[K]): string {
  if (changed.length === 0) return 'Değişiklik yok';
  switch (key) {
    case 'livekit': {
      const parts: string[] = [];
      if (changed.includes('url')) parts.push(`URL → ${(after as LiveKitSettings).url}`);
      if (changed.includes('apiKey')) parts.push('API Key güncellendi');
      if (changed.includes('apiSecret')) parts.push('API Secret güncellendi');
      return parts.join(' · ');
    }
    case 'access':
      return `Ek süper komutan sayısı: ${(after as AccessSettings).superCommanderEmails.length}`;
    case 'mail': {
      const parts: string[] = [];
      const m = after as MailSettings;
      if (changed.includes('fromName') || changed.includes('fromAddress')) parts.push(`Gönderen → ${m.fromName} <${m.fromAddress}>`);
      if (changed.includes('resendApiKey')) parts.push(m.resendApiKey ? 'Resend anahtarı güncellendi' : 'Resend anahtarı kaldırıldı');
      return parts.join(' · ');
    }
  }
}

/** İstemciye hiç gösterilmeyen alanlar; boş gönderilirse mevcut değer korunur. */
const SECRET_FIELDS: Record<SectionKey, readonly string[]> = {
  livekit: ['apiSecret'],
  access: [],
  mail: ['resendApiKey'],
};

export interface WriteOptions {
  /** Açıkça silinmek istenen gizli alanlar (ör. Resend anahtarını kaldır). */
  clearSecrets?: string[];
}

/**
 * Bir bölümü doğrulayıp kaydeder. Gizli alanlar boş gönderilirse mevcut
 * değer korunur; silmek için `clearSecrets` kullanılır.
 */
export async function writeSection<K extends SectionKey>(
  key: K,
  input: Partial<SettingsSections[K]>,
  actorEmail: string,
  options: WriteOptions = {},
): Promise<SectionRecord<K>> {
  if (!adminDb) {
    throw new Error('Firebase Admin bağlantısı yok (FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY). Ayarlar veritabanına yazılamıyor.');
  }

  const current = await readSection(key, { fresh: true });
  const merged: Record<string, unknown> = { ...asRecord(current.data) };
  const allowedFields = new Set(Object.keys(asRecord(envFallback(key))));
  const secretFields = SECRET_FIELDS[key];
  const clear = new Set((options.clearSecrets || []).filter(f => secretFields.includes(f)));

  for (const [field, value] of Object.entries(input as Record<string, unknown>)) {
    if (!allowedFields.has(field) || value === undefined) continue;
    if (secretFields.includes(field) && typeof value === 'string' && value.trim() === '') continue;
    merged[field] = value;
  }
  for (const field of clear) merged[field] = '';

  const validated = validateSection(key, merged as Partial<SettingsSections[K]>);
  const changed = diffFields(asRecord(current.data), asRecord(validated));
  const now = new Date();

  try {
    const docRef = adminDb.collection(SETTINGS_COLLECTION).doc(key);
    await docRef.set({ ...validated, updatedAt: now, updatedBy: actorEmail }, { merge: false });

    if (changed.length > 0 || current.source !== 'database') {
      await adminDb.collection(AUDIT_COLLECTION).add({
        section: key,
        actorEmail,
        at: now,
        changedFields: changed,
        summary: current.source === 'database' ? summarize(key, changed, validated) : `İlk kayıt (${current.source === 'environment' ? 'env değerlerinden taşındı' : 'yeni'})`,
      });
    }
    lastAdminError = null;
  } catch (err) {
    lastAdminError = describeAdminError(err);
    console.error(`[systemSettings] "${key}" yazılamadı:`, err);
    throw new Error(`Veritabanına yazılamadı: ${lastAdminError}`);
  }

  invalidateSettingsCache(key);
  const record: SectionRecord<K> = {
    data: validated,
    source: 'database',
    updatedAt: now.toISOString(),
    updatedBy: actorEmail,
  };
  cache.set(key, { record, expires: Date.now() + CACHE_TTL_MS });
  if (key === 'access') registerSuperCommanders((validated as AccessSettings).superCommanderEmails);
  return record;
}

export async function listAudit(limit = 25): Promise<AuditEntry[]> {
  if (!adminDb) return [];
  try {
    const snap = await adminDb.collection(AUDIT_COLLECTION).orderBy('at', 'desc').limit(limit).get();
    return snap.docs.map(d => {
      const r = d.data();
      return {
        id: d.id,
        section: r.section as SectionKey,
        actorEmail: String(r.actorEmail || ''),
        at: toIso(r.at) || '',
        changedFields: Array.isArray(r.changedFields) ? r.changedFields.map(String) : [],
        summary: String(r.summary || ''),
      };
    });
  } catch (err) {
    console.warn('[systemSettings] denetim günlüğü okunamadı:', err);
    return [];
  }
}

// ─── Yönetim sayfası için maskelenmiş görünüm ──────────────────────────────

export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 8) return '••••••••';
  return `${'•'.repeat(Math.min(12, secret.length - 4))}${secret.slice(-4)}`;
}

export interface CoreEnvStatus {
  key: string;
  label: string;
  present: boolean;
  publicValue?: string;
}

/**
 * Çekirdek (bootstrap) yapılandırma: veritabanına ulaşmak için zorunlu olduklarından
 * bunlar env'de kalmak zorundadır. Sayfada yalnızca "tanımlı mı" bilgisi gösterilir.
 */
export function getCoreEnvStatus(): CoreEnvStatus[] {
  // DİKKAT: `process.env[k]` gibi dinamik erişim derleme zamanında yerine konmaz;
  // next.config `env` bloğu ve netlify.toml build ortamından gelen değerler yalnızca
  // `process.env.SABİT_AD` biçimindeki statik referanslarda görünür. Bu yüzden her
  // değişken açıkça okunur — aksi hâlde çalışan bir kurulum "Eksik" görünür.
  const has = (v: string | undefined) => !!(v && v.trim());
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const nextAuthUrl = process.env.NEXTAUTH_URL;
  return [
    { key: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID', label: 'Firebase Proje', present: has(projectId), publicValue: projectId },
    { key: 'FIREBASE_CLIENT_EMAIL', label: 'Firebase Admin (servis hesabı)', present: has(process.env.FIREBASE_CLIENT_EMAIL) && (has(process.env.FIREBASE_PRIVATE_KEY) || has(process.env.FIREBASE_PRIVATE_KEY_BASE64)) },
    { key: 'NEXTAUTH_SECRET', label: 'NextAuth Secret', present: has(process.env.NEXTAUTH_SECRET) },
    { key: 'NEXTAUTH_URL', label: 'NextAuth URL', present: has(nextAuthUrl), publicValue: nextAuthUrl },
    { key: 'GOOGLE_CLIENT_ID', label: 'Google OAuth', present: has(process.env.GOOGLE_CLIENT_ID) && has(process.env.GOOGLE_CLIENT_SECRET) },
  ];
}

export interface SettingsOverview {
  rootCommanderEmail: string;
  /** Admin SDK başlatıldı VE son Firestore işlemi başarılı. */
  adminDbConnected: boolean;
  /** Bağlantı sorunluysa yöneticiye gösterilecek açıklama. */
  adminDbError: string | null;
  livekit: SectionMeta & { url: string; apiKey: string; apiSecretMasked: string; hasApiSecret: boolean };
  access: SectionMeta & { superCommanderEmails: string[] };
  mail: SectionMeta & { fromName: string; fromAddress: string; resendApiKeyMasked: string; hasResendApiKey: boolean };
  core: CoreEnvStatus[];
  audit: AuditEntry[];
}

export async function getSettingsOverview(): Promise<SettingsOverview> {
  const [livekit, access, mail, audit] = await Promise.all([
    readSection('livekit', { fresh: true }),
    readSection('access', { fresh: true }),
    readSection('mail', { fresh: true }),
    listAudit(25),
  ]);

  const adminDbError = !adminDb ? (adminInitError || 'Firebase Admin başlatılamadı.') : lastAdminError;

  return {
    rootCommanderEmail: SUPER_COMMANDER_EMAIL,
    adminDbConnected: !!adminDb && !adminDbError,
    adminDbError,
    livekit: {
      source: livekit.source, updatedAt: livekit.updatedAt, updatedBy: livekit.updatedBy,
      url: livekit.data.url,
      apiKey: livekit.data.apiKey,
      apiSecretMasked: maskSecret(livekit.data.apiSecret),
      hasApiSecret: !!livekit.data.apiSecret,
    },
    access: {
      source: access.source, updatedAt: access.updatedAt, updatedBy: access.updatedBy,
      superCommanderEmails: access.data.superCommanderEmails,
    },
    mail: {
      source: mail.source, updatedAt: mail.updatedAt, updatedBy: mail.updatedBy,
      fromName: mail.data.fromName,
      fromAddress: mail.data.fromAddress,
      resendApiKeyMasked: maskSecret(mail.data.resendApiKey),
      hasResendApiKey: !!mail.data.resendApiKey,
    },
    core: getCoreEnvStatus(),
    audit,
  };
}
