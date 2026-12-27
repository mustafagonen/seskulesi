import { deflateRawSync } from 'zlib';
import { DataPacket_Kind, RoomServiceClient } from 'livekit-server-sdk';
import { adminDb } from '@/lib/firebase-admin';
import { getLiveKitSettings } from '@/lib/system-settings';
import { LIVE_TOPIC, type LiveDoc, type LiveGame, type LiveMessage, type LivePacket } from './live-types';

/**
 * Oyun masalarının saklanması ve dağıtılması.
 *
 *  - Her masanın TEK belgesi vardır (eller dahil tam durum); istemciler onu okuyamaz.
 *  - Değişiklik, odadaki herkese LiveKit veri kanalından gider. Eskiden herkese açık
 *    ikinci bir belge yazılıyor ve odadaki her kişi onu dinliyordu: her hamle, kişi
 *    başına bir Firestore okuması demekti ve günlük kotayı oyunlar bitiriyordu.
 *  - Kaçan paket için istemci `listLive` ile tam listeyi ister.
 */
export class GameError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export function gameDb() {
  if (!adminDb) throw new GameError('Sunucu Firebase yapılandırması eksik.', 503);
  return adminDb;
}

let quotaUntil = 0;

export function quotaHot() {
  return Date.now() < quotaUntil;
}

export function noteQuota(err: unknown) {
  const code = (err as { code?: number })?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (code === 8 || /quota exceeded/i.test(msg)) {
    quotaUntil = Date.now() + 90_000;
    return true;
  }
  return false;
}

const secrets = () => gameDb().collection('gameSecrets');

/** Blackjack masasında oyuncuların fişi durur; eski yerinde kalır ki hiçbir bakiye kaybolmasın. */
export function tableRef(game: LiveGame, roomId: string, tableId: string) {
  return game === 'blackjack'
    ? gameDb().collection('rooms').doc(roomId).collection('blackjack').doc(tableId)
    : secrets().doc(`${game}__${roomId}__${tableId}`);
}

export const newTableId = () => secrets().doc().id;

export interface StoredTable {
  game: LiveGame;
  tableId: string;
  data: FirebaseFirestore.DocumentData;
}

/** Odadaki kayıtlı masalar (blackjack hariç). Tek sorgu: masa başına bir okuma. */
export async function storedTables(roomId: string, game?: LiveGame): Promise<StoredTable[]> {
  const snap = await secrets().where('roomId', '==', roomId).get();
  return snap.docs
    .map((d) => ({ game: d.data().gameId as LiveGame, tableId: String(d.data().tableId), data: d.data() }))
    .filter((t) => !game || t.game === game);
}

const nextRev = (prev: unknown) => Math.max(Date.now(), (Number(prev) || 0) + 1);

/** Tam durumu kaydeder; odaya gönderilecek (elleri kapalı) paketi döndürür. */
export function saveTable(
  tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch,
  game: LiveGame,
  roomId: string,
  tableId: string,
  full: LiveDoc,
  open: LiveDoc,
  prev?: FirebaseFirestore.DocumentData,
): LivePacket {
  const rev = nextRev(prev?.rev);
  (tx as FirebaseFirestore.WriteBatch).set(tableRef(game, roomId, tableId), { ...full, roomId, tableId, rev });
  return { game, tableId, rev, doc: open };
}

export function dropTable(
  tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch,
  game: LiveGame,
  roomId: string,
  tableId: string,
  prev?: FirebaseFirestore.DocumentData,
): LivePacket {
  // Zaten olmayan belge için silme hakkı harcanmaz.
  if (prev) (tx as FirebaseFirestore.WriteBatch).delete(tableRef(game, roomId, tableId));
  return { game, tableId, rev: nextRev(prev?.rev), doc: null };
}

/** LiveKit güvenilir veri paketi sınırı 15 KB; başlık için pay bırakılır. */
const MAX_PACKET = 14_000;
const PUBLISH_TIMEOUT_MS = 2_000;

let client: { key: string; service: RoomServiceClient } | null = null;

async function roomService() {
  const { url, apiKey, apiSecret } = await getLiveKitSettings();
  const key = `${url}|${apiKey}|${apiSecret}`;
  if (client?.key !== key) client = { key, service: new RoomServiceClient(url, apiKey, apiSecret) };
  return client.service;
}

/** Paketleri odaya yollar. Gönderilemezse `false`: hamleyi yapan istemci odaya "yenile" der. */
export async function publish(roomId: string, packets: (LivePacket | null | undefined)[]): Promise<boolean> {
  const list = packets.filter((p): p is LivePacket => !!p);
  if (!list.length) return true;
  const encode = (message: LiveMessage) => deflateRawSync(Buffer.from(JSON.stringify(message)));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    let data = encode({ roomId, at: Date.now(), packets: list });
    if (data.length > MAX_PACKET) data = encode({ roomId, at: Date.now(), packets: [] });
    const service = await roomService();
    await Promise.race([
      service.sendData(roomId, new Uint8Array(data), DataPacket_Kind.RELIABLE, { topic: LIVE_TOPIC }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('zaman aşımı')), PUBLISH_TIMEOUT_MS); }),
    ]);
    return true;
  } catch (err) {
    console.warn('[games] masa odaya duyurulamadı:', err instanceof Error ? err.message : err);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Hamle sonucunu odaya duyurur. Paket yanıtta da döner: hamleyi yapan, kendi
 * değişikliğini veri kanalını beklemeden görür.
 */
export async function announce<T extends { packet: LivePacket | null }>(roomId: string, out: T): Promise<T & { pushed: boolean }> {
  return { ...out, pushed: await publish(roomId, [out.packet]) };
}
