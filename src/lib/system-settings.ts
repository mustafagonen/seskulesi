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
 *  - Her kayıt Firestore'dan bağımsız bir yedek depoya da (Netlify Blobs,
 *    `settings-mirror.ts`) yazılır. İkisinden EN YENİSİ geçerlidir; Firestore
 *    kotası dolsa bile ayarlar okunur ve LiveKit hesabı değiştirilebilir.
 *    Firestore geri gelince eksik kayıtlar oraya kendiliğinden işlenir.
 *  - Kısa süreli bellek içi önbellek (TTL) her istekte Firestore'a gidilmesini
 *    önler; kayıt sonrası önbellek anında temizlenir.
 *  - Her değişiklik `systemSettingsAudit` koleksiyonuna işlenir (kim, ne zaman,
 *    hangi alanlar).
 */
import { adminDb, adminInitError } from '@/lib/firebase-admin';
import { registerSuperCommanders, normalizeEmail, SUPER_COMMANDER_EMAIL } from '@/lib/roles';
import { readMirror, writeMirror, type MirrorAudit, type MirrorRecord } from '@/lib/settings-mirror';

export const SETTINGS_COLLECTION = 'systemSettings';
export const AUDIT_COLLECTION = 'systemSettingsAudit';

/** Önbellek ömrü. Ayarlar seyrek değişir; her oturum isteğinde okumak kotayı yer. */
const CACHE_TTL_MS = 10 * 60_000;
/** Yedek depo Firestore kotası yemez; başka örnekte yapılan kayıt bu sürede görülür. */
const MIRROR_RECHECK_MS = 30_000;
/** Kota dolunca SDK ~9 sn yeniden dener; sayfa bunu beklemesin. */
const FIRESTORE_TIMEOUT_MS = 6_000;
/** Hata sonrası Firestore'a bu süre boyunca hiç gidilmez. */
const FIRESTORE_COOLDOWN_MS = 20_000;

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

export type SettingsSource = 'database' | 'mirror' | 'environment' | 'empty';

export interface SectionMeta {
  source: SettingsSource;
  updatedAt: string | null;
  updatedBy: string | null;
  /**
   * Değer kesin mi? Firestore okunamadı ve yedekte de kayıt yoksa `false`:
   * gösterilen env değeri, gerçek kaydın yerine geçen bir tahmindir.
   */
  known: boolean;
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
  mirrorCheckedAt: number;
}

const cache = new Map<SectionKey, CacheEntry<SectionKey>>();

/** Son Firestore (Admin SDK) hatası — konsolda gerçek bağlantı durumunu göstermek için. */
let lastAdminError: string | null = null;
let firestoreRetryAt = 0;
/** Yedek depo bu ortamda çalışıyor mu? (Netlify dışında çalışmaz.) */
let mirrorAvailable = false;

/** gRPC/OpenSSL hatalarını yöneticinin anlayacağı dile çevirir. */
export function describeAdminError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/RESOURCE_EXHAUSTED|quota exceeded/i.test(msg)) {
    return 'Firestore kullanım kotası doldu (RESOURCE_EXHAUSTED). Ücretsiz planda günlük kota Pasifik saatiyle gece yarısı (Türkiye saatiyle 10:00–11:00) sıfırlanır.';
  }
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

/** Firestore işlemini süreyle sınırlar; hatayı (geç gelse bile) tanı için saklar. */
export async function guardFirestore<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Firestore ${FIRESTORE_TIMEOUT_MS / 1000} sn içinde yanıt vermedi; kota dolmuş olabilir.`)),
      FIRESTORE_TIMEOUT_MS,
    );
  });
  // Süre dolduktan sonra gelen asıl hata daha açıklayıcıdır; onu göster.
  work.catch(err => { lastAdminError = describeAdminError(err); });
  try {
    return await Promise.race([work, limit]);
  } catch (err) {
    lastAdminError = describeAdminError(err);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Depodan gelen ham alanları güvenli bir bölüm nesnesine çevirir. */
function parseSection<K extends SectionKey>(key: K, raw: Record<string, unknown>): SettingsSections[K] {
  const data = { ...envFallback(key), ...pickSectionFields(key, raw) } as SettingsSections[K];
  if (key !== 'access') return data;
  // Elle düzenlenmiş bir belgeye karşı savunma: normalize et, kökü ve tekrarları at.
  const list = (data as AccessSettings).superCommanderEmails;
  const emails = Array.from(new Set(
    (Array.isArray(list) ? list : []).map(e => normalizeEmail(String(e))).filter(e => e && e !== SUPER_COMMANDER_EMAIL)
  ));
  return { superCommanderEmails: emails } as SettingsSections[K];
}

type FirestoreRead<K extends SectionKey> = { ok: true; record: SectionRecord<K> | null } | { ok: false };

async function readFirestore<K extends SectionKey>(key: K): Promise<FirestoreRead<K>> {
  if (!adminDb || Date.now() < firestoreRetryAt) return { ok: false };
  try {
    const snap = await guardFirestore(adminDb.collection(SETTINGS_COLLECTION).doc(key).get());
    lastAdminError = null; // okuma başarılı → bağlantı sağlıklı
    if (!snap.exists) return { ok: true, record: null };
    const raw = (snap.data() || {}) as Record<string, unknown>;
    return {
      ok: true,
      record: {
        data: parseSection(key, raw),
        source: 'database',
        updatedAt: toIso(raw.updatedAt),
        updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : null,
        known: true,
      },
    };
  } catch (err) {
    firestoreRetryAt = Date.now() + FIRESTORE_COOLDOWN_MS;
    console.error(`[systemSettings] "${key}" Firestore'dan okunamadı:`, err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

/** Bölümü ve bekleyen denetim kayıtlarını tek seferde yazar. Kimlikler sabit olduğundan tekrar yazmak zararsızdır. */
async function writeFirestore(key: SectionKey, record: MirrorRecord, audits: MirrorAudit[]): Promise<boolean> {
  if (!adminDb) return false;
  try {
    const batch = adminDb.batch();
    batch.set(adminDb.collection(SETTINGS_COLLECTION).doc(key), {
      ...record.data,
      updatedAt: record.updatedAt ? new Date(record.updatedAt) : new Date(),
      updatedBy: record.updatedBy,
    });
    for (const { id, ...audit } of audits) {
      batch.set(adminDb.collection(AUDIT_COLLECTION).doc(id), { ...audit, at: new Date(audit.at) });
    }
    await guardFirestore(batch.commit());
    return true;
  } catch (err) {
    console.error(`[systemSettings] "${key}" Firestore'a yazılamadı:`, err instanceof Error ? err.message : err);
    return false;
  }
}

function fromMirror<K extends SectionKey>(key: K, mirror: MirrorRecord): SectionRecord<K> {
  return {
    data: parseSection(key, mirror.data),
    source: 'mirror',
    updatedAt: mirror.updatedAt,
    updatedBy: mirror.updatedBy,
    known: true,
  };
}

const stampOf = (record: { updatedAt: string | null } | null | undefined): number =>
  (record?.updatedAt && Date.parse(record.updatedAt)) || 0;

const isStored = (record: SectionMeta): boolean => record.source === 'database' || record.source === 'mirror';

function remember<K extends SectionKey>(key: K, record: SectionRecord<K>, ttl: number): SectionRecord<K> {
  const now = Date.now();
  if (key === 'access') registerSuperCommanders((record.data as AccessSettings).superCommanderEmails);
  cache.set(key, { record, expires: now + ttl, mirrorCheckedAt: now });
  return record;
}

/**
 * Bir ayar bölümünü döndürür: önce önbellek, sonra Firestore ile yedek
 * deponun en yenisi, en son env.
 * `access` bölümü okunduğunda süper komutan kayıt defteri de güncellenir.
 */
export async function readSection<K extends SectionKey>(key: K, opts?: { fresh?: boolean }): Promise<SectionRecord<K>> {
  const now = Date.now();
  const cached = cache.get(key) as CacheEntry<K> | undefined;

  if (!opts?.fresh && cached && cached.expires > now) {
    if (now - cached.mirrorCheckedAt > MIRROR_RECHECK_MS) {
      cached.mirrorCheckedAt = now;
      const mirror = await readMirror(key);
      if (mirror.ok && mirror.record && stampOf(mirror.record) > stampOf(cached.record)) {
        return remember(key, fromMirror(key, mirror.record), CACHE_TTL_MS);
      }
    }
    if (key === 'access') registerSuperCommanders((cached.record.data as AccessSettings).superCommanderEmails);
    return cached.record;
  }

  const [primary, mirror] = await Promise.all([readFirestore(key), readMirror(key)]);
  mirrorAvailable = mirror.ok;
  const mirrored = mirror.ok ? mirror.record : null;

  if (primary.ok) {
    const stored = primary.record;
    if (mirrored && (!stored || stampOf(mirrored) > stampOf(stored))) {
      // Firestore kapalıyken yapılan kayıt: şimdi oraya da işle.
      const synced = await writeFirestore(key, mirrored, mirrored.pendingAudit ?? []);
      if (synced && mirrored.pendingAudit?.length) {
        await writeMirror(key, { data: mirrored.data, updatedAt: mirrored.updatedAt, updatedBy: mirrored.updatedBy });
      }
      const record = fromMirror(key, mirrored);
      return remember(key, synced ? { ...record, source: 'database' } : record, CACHE_TTL_MS);
    }
    if (stored) {
      const stale = !mirrored || stampOf(mirrored) !== stampOf(stored)
        || diffFields(asRecord(parseSection(key, mirrored.data)), asRecord(stored.data)).length > 0;
      if (mirror.ok && stale) {
        await writeMirror(key, { data: { ...asRecord(stored.data) }, updatedAt: stored.updatedAt, updatedBy: stored.updatedBy });
      }
      return remember(key, stored, CACHE_TTL_MS);
    }
  } else {
    // Firestore yok: yedek ile bellekteki son bilinen değerin en yenisi.
    const lastKnown = cached && isStored(cached.record) ? cached.record : null;
    if (mirrored && stampOf(mirrored) >= stampOf(lastKnown)) return remember(key, fromMirror(key, mirrored), CACHE_TTL_MS);
    if (lastKnown) return remember(key, lastKnown, CACHE_TTL_MS);
  }

  const fallback = envFallback(key);
  return remember(key, {
    data: fallback,
    source: isEmptySection(key, fallback) ? 'empty' : 'environment',
    updatedAt: null,
    updatedBy: null,
    known: primary.ok,
  }, primary.ok ? CACHE_TTL_MS : 60_000);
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
 *
 * Firestore ve yedek depodan en az birine yazılması yeterlidir.
 */
export async function writeSection<K extends SectionKey>(
  key: K,
  input: Partial<SettingsSections[K]>,
  actorEmail: string,
  options: WriteOptions = {},
): Promise<SectionRecord<K>> {
  const current = await readSection(key, { fresh: true });

  if (!current.known) {
    // Gerçek kayıt okunamıyor. Üzerine tahminle yazmak süper komutan listesini
    // veya posta anahtarını silebilir; LiveKit ise ancak eksiksiz girilirse güvenlidir.
    if (key !== 'livekit') {
      throw new Error('Firestore\'a ulaşılamadığı için mevcut kayıt okunamıyor. Üzerine yazmamak için bu bölüm şu an kaydedilemez.');
    }
    if (!(input as Partial<LiveKitSettings>).apiSecret?.trim()) {
      throw new SettingsValidationError('Kayıtlı secret şu an okunamıyor. Yeni hesabın API Secret değerini de girin.', 'apiSecret');
    }
  }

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
  const at = new Date().toISOString();

  const audits: MirrorAudit[] = [];
  if (changed.length > 0 || !isStored(current)) {
    const firstSave = `İlk kayıt (${current.source === 'environment' ? 'env değerlerinden taşındı' : 'yeni'})`;
    audits.push({
      id: `${key}_${Date.parse(at)}`,
      section: key,
      actorEmail,
      at,
      changedFields: changed,
      summary: current.known && !isStored(current) ? firstSave : summarize(key, changed, validated),
    });
  }

  // Önce yedek: Firestore yanıt vermese de kayıt güvende olsun.
  const previous = await readMirror(key);
  const pendingAudit = [...((previous.ok && previous.record?.pendingAudit) || []), ...audits].slice(-20);
  const stored: MirrorRecord = { data: { ...asRecord(validated) }, updatedAt: at, updatedBy: actorEmail };
  const mirrorSaved = await writeMirror(key, { ...stored, pendingAudit });
  const firestoreSaved = await writeFirestore(key, stored, pendingAudit);

  if (!mirrorSaved && !firestoreSaved) {
    throw new Error(`Ayarlar kaydedilemedi: ${lastAdminError || adminInitError || 'Firestore\'a ve yedek depoya ulaşılamıyor.'}`);
  }
  if (mirrorSaved && firestoreSaved && pendingAudit.length > 0) await writeMirror(key, stored);

  return remember(key, {
    data: validated,
    source: firestoreSaved ? 'database' : 'mirror',
    updatedAt: at,
    updatedBy: actorEmail,
    known: true,
  }, CACHE_TTL_MS);
}

export async function listAudit(limit = 25): Promise<AuditEntry[]> {
  if (!adminDb || Date.now() < firestoreRetryAt) return [];
  try {
    const snap = await guardFirestore(adminDb.collection(AUDIT_COLLECTION).orderBy('at', 'desc').limit(limit).get());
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
  /** Firestore'dan bağımsız yedek depo kullanılabiliyor mu? */
  mirrorAvailable: boolean;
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
    mirrorAvailable,
    livekit: {
      source: livekit.source, updatedAt: livekit.updatedAt, updatedBy: livekit.updatedBy, known: livekit.known,
      url: livekit.data.url,
      apiKey: livekit.data.apiKey,
      apiSecretMasked: maskSecret(livekit.data.apiSecret),
      hasApiSecret: !!livekit.data.apiSecret,
    },
    access: {
      source: access.source, updatedAt: access.updatedAt, updatedBy: access.updatedBy, known: access.known,
      superCommanderEmails: access.data.superCommanderEmails,
    },
    mail: {
      source: mail.source, updatedAt: mail.updatedAt, updatedBy: mail.updatedBy, known: mail.known,
      fromName: mail.data.fromName,
      fromAddress: mail.data.fromAddress,
      resendApiKeyMasked: maskSecret(mail.data.resendApiKey),
      hasResendApiKey: !!mail.data.resendApiKey,
    },
    core: getCoreEnvStatus(),
    audit,
  };
}
