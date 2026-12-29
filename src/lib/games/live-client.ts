'use client';

import { LIVE_TOPIC, type LiveDoc, type LiveGame, type LiveMessage, type LivePacket } from './live-types';

/**
 * Odadaki oyun masalarının tarayıcıdaki tek kaynağı. Firestore dinlemez:
 *  - ilk hali sunucudan bir kez listelenir,
 *  - sonraki her değişiklik LiveKit veri kanalından gelir,
 *  - bağlantı kopup gelirse ya da paket kaçarsa liste yeniden istenir.
 */
export interface LiveTable {
  id: string;
  /** Son değişikliğin damgası (yaklaşık sunucu saati, ms). */
  rev: number;
  doc: LiveDoc;
}

export { LIVE_TOPIC };

type Row = LivePacket;
type Listener = (tables: LiveTable[]) => void;

interface Channel {
  rows: Map<string, Row>;
  listeners: Map<LiveGame, Set<Listener>>;
  loaded: boolean;
  /** Son tam listelemenin zamanı. */
  syncedAt: number;
  syncing: Promise<void> | null;
  again: boolean;
  timer: number;
  retry: number;
}

const channels = new Map<string, Channel>();
/** Paket hiç kaçmasa da arada bir doğrula (ör. LiveKit bağlantısı yokken kurulan masa). */
const SAFETY_SYNC_MS = 5 * 60_000;
/** "Yenile" çağrıları bir araya toplanır; kimse bununla sunucuyu yoramaz. */
const NUDGE_GAP_MS = 2_000;

let clockOffset = 0;
let clockSamples = 0;

/** Sunucu saati: süreler ona göre yazılır, bilgisayarın saati kaymış olabilir. */
export function serverClock() {
  return Date.now() + clockOffset;
}

export function noteServerTime(serverNow: unknown, sentAt: number) {
  if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return;
  // Gidiş-dönüşün ortası sunucunun cevap anına en yakın tahmin.
  const sample = serverNow - (sentAt + Date.now()) / 2;
  clockOffset = clockSamples === 0 ? sample : clockOffset * 0.7 + sample * 0.3;
  clockSamples += 1;
}

export interface LiveReply {
  error?: string;
  serverNow?: number;
  /** false: sunucu değişikliği odaya duyuramadı. */
  pushed?: boolean;
  packet?: LivePacket | null;
}

/** Oyun isteklerinin ortak yolu: zaman aşımı, saat ölçümü ve hata metni. */
export async function gameCall<T extends LiveReply>(path: string, body: Record<string, unknown>): Promise<T> {
  // Yanıt vermeyen istek hamle sırasını sonsuza dek kilitlemesin.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  const sentAt = Date.now();
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch {
    throw new Error(ctl.signal.aborted ? 'Masa yanıt vermedi, tekrar dene.' : 'Bağlantı hatası, tekrar dene.');
  } finally {
    clearTimeout(timer);
  }
  const data = (await res.json().catch(() => ({}))) as T;
  noteServerTime(data.serverNow, sentAt);
  if (!res.ok || data.error) throw new Error(data.error || 'Masa güncellenemedi.');
  if (data.packet && typeof body.roomId === 'string') applyPackets(body.roomId, [data.packet]);
  if (data.pushed === false) nudgePeers?.();
  return data;
}

const keyOf = (game: LiveGame, id: string) => `${game}/${id}`;

function tablesOf(ch: Channel, game: LiveGame): LiveTable[] {
  const out: LiveTable[] = [];
  for (const row of ch.rows.values()) if (row.game === game && row.doc) out.push({ id: row.tableId, rev: row.rev, doc: row.doc });
  return out;
}

function emit(ch: Channel, games: Iterable<LiveGame>) {
  for (const game of games) {
    const tables = tablesOf(ch, game);
    ch.listeners.get(game)?.forEach((fn) => fn(tables));
  }
}

function apply(ch: Channel, packets: LivePacket[]) {
  const touched = new Set<LiveGame>();
  for (const p of packets) {
    const key = keyOf(p.game, p.tableId);
    const known = ch.rows.get(key);
    if (known && known.rev >= p.rev) continue;
    // Kalkan masanın damgası da saklanır: geç gelen eski paket onu geri getirmesin.
    ch.rows.set(key, p);
    touched.add(p.game);
  }
  if (touched.size) emit(ch, touched);
}

/** Sunucudan gelen son halleri işler (süpürme, temizleme). */
export function applyPackets(roomId: string, packets: LivePacket[]) {
  const ch = channels.get(roomId);
  if (ch) apply(ch, packets);
}

function sync(roomId: string, ch: Channel): Promise<void> {
  if (ch.syncing) { ch.again = true; return ch.syncing; }
  ch.syncing = gameCall<LiveReply & { at: number; packets: LivePacket[] }>('/api/games/live', { roomId, op: 'list' })
    .then((out) => {
      const listed = new Set(out.packets.map((p) => keyOf(p.game, p.tableId)));
      const gone: LivePacket[] = [];
      for (const [key, row] of ch.rows) {
        if (row.doc && !listed.has(key) && row.rev < out.at) gone.push({ ...row, rev: row.rev + 1, doc: null });
      }
      const first = !ch.loaded;
      ch.loaded = true;
      ch.retry = 0;
      apply(ch, [...out.packets, ...gone]);
      // Odada masa yoksa da izleyenler listenin geldiğini bilsin; yoksa yükleme ekranında beklerler.
      if (first) emit(ch, ch.listeners.keys());
    })
    .catch(() => { ch.retry = Math.min(ch.retry + 1, 5); })
    .finally(() => {
      ch.syncing = null;
      ch.syncedAt = Date.now();
      if (ch.again) { ch.again = false; plan(roomId, ch, NUDGE_GAP_MS); }
      else plan(roomId, ch, ch.retry ? 3_000 * 2 ** ch.retry : SAFETY_SYNC_MS);
    });
  return ch.syncing;
}

function plan(roomId: string, ch: Channel, delay: number) {
  window.clearTimeout(ch.timer);
  ch.timer = window.setTimeout(() => {
    if (channels.get(roomId) !== ch) return;
    // Arka plandaki sekme boşuna sormasın; öne gelince `refreshTables` çağrılır.
    if (document.hidden && ch.loaded && !ch.retry) { plan(roomId, ch, SAFETY_SYNC_MS); return; }
    void sync(roomId, ch);
  }, delay);
}

/** Listeyi yeniden ister. Sık çağrılsa da sunucuya en çok 2 saniyede bir gidilir. */
export function refreshTables(roomId: string) {
  const ch = channels.get(roomId);
  if (!ch) return;
  if (ch.syncing) { ch.again = true; return; }
  plan(roomId, ch, Math.max(0, ch.syncedAt + NUDGE_GAP_MS - Date.now()));
}

/** Bir oyunun odadaki masalarını izler; dönen fonksiyon izlemeyi bırakır. */
export function watchTables(roomId: string, game: LiveGame, fn: Listener): () => void {
  let ch = channels.get(roomId);
  if (!ch) {
    ch = { rows: new Map(), listeners: new Map(), loaded: false, syncedAt: 0, syncing: null, again: false, timer: 0, retry: 0 };
    channels.set(roomId, ch);
    void sync(roomId, ch);
  }
  const channel = ch;
  const set = channel.listeners.get(game) ?? new Set<Listener>();
  channel.listeners.set(game, set);
  set.add(fn);
  if (channel.loaded) fn(tablesOf(channel, game));
  return () => {
    set.delete(fn);
    // Hemen kapatma: katman değişiminde yeniden abone olununca liste baştan okunmasın.
    window.setTimeout(() => {
      if (channels.get(roomId) !== channel) return;
      for (const s of channel.listeners.values()) if (s.size) return;
      window.clearTimeout(channel.timer);
      channels.delete(roomId);
    }, 3_000);
  };
}

// ─── LiveKit veri kanalı ────────────────────────────────────────────────────

let nudgePeers: (() => void) | null = null;

/** Sunucu duyuramadığında odadakilere "listeyi yenile" demek için kullanılır. */
export function setPeerNudge(fn: (() => void) | null) {
  nudgePeers = fn;
}

async function inflate(data: Uint8Array): Promise<string> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

/**
 * Yalnızca sunucudan gelen paket masayı değiştirebilir. Bir katılımcının
 * yolladığı (sahte olabilir) en fazla listeyi yeniden okutur.
 */
export async function receiveLive(roomId: string, data: Uint8Array, fromServer: boolean) {
  const ch = channels.get(roomId);
  if (!ch) return;
  if (!fromServer) { refreshTables(roomId); return; }
  try {
    const message = JSON.parse(await inflate(data)) as LiveMessage;
    if (message.roomId !== roomId) return;
    if (message.packets.length) apply(ch, message.packets);
    else refreshTables(roomId);
  } catch (err) {
    console.warn('[games] masa paketi okunamadı:', err);
    refreshTables(roomId);
  }
}
