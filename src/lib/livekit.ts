import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import {
  getLiveKitSettings,
  validateLiveKit,
  readSection,
  type LiveKitSettings,
} from '@/lib/system-settings';

// Geriye dönük uyumluluk: diğer sunucu modülleri buradan içe aktarmaya devam eder.
export { getLiveKitSettings };
export type { LiveKitSettings };

export async function createLiveKitToken(
  roomName: string,
  participantName: string,
  participantId: string
): Promise<string> {
  const { apiKey, apiSecret } = await getLiveKitSettings();

  const at = new AccessToken(apiKey, apiSecret, {
    identity: participantId,
    name: participantName,
    ttl: '4h',
  });

  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return await at.toJwt();
}

export interface LiveKitTestResult {
  ok: boolean;
  latencyMs: number;
  roomCount?: number;
  activeParticipants?: number;
  error?: string;
}

/**
 * Verilen (veya kayıtlı) bilgilerle LiveKit sunucusuna gerçek bir API çağrısı
 * yapar (RoomService.ListRooms). Hem URL hem de anahtar/secret doğrulanmış olur.
 * Draft'ta secret boşsa kayıtlı secret kullanılır.
 */
export async function testLiveKitConnection(draft?: Partial<LiveKitSettings>): Promise<LiveKitTestResult> {
  const started = Date.now();
  try {
    let settings: LiveKitSettings;
    if (draft) {
      const saved = (await readSection('livekit', { fresh: true })).data;
      settings = validateLiveKit({
        url: draft.url ?? saved.url,
        apiKey: draft.apiKey ?? saved.apiKey,
        apiSecret: draft.apiSecret?.trim() ? draft.apiSecret : saved.apiSecret,
      });
    } else {
      settings = await getLiveKitSettings();
    }

    const client = new RoomServiceClient(settings.url, settings.apiKey, settings.apiSecret);
    const rooms = await Promise.race([
      client.listRooms(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('LiveKit sunucusu 8 sn içinde yanıt vermedi.')), 8000)),
    ]);

    return {
      ok: true,
      latencyMs: Date.now() - started,
      roomCount: rooms.length,
      activeParticipants: rooms.reduce((sum, r) => sum + (r.numParticipants || 0), 0),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // livekit-server-sdk Twirp hataları: 401 → anahtar/secret hatalı
    const friendly = /401|unauthorized|invalid token|signature/i.test(message)
      ? 'Kimlik doğrulama başarısız: API Key veya API Secret hatalı.'
      : /ENOTFOUND|ECONNREFUSED|fetch failed|getaddrinfo/i.test(message)
        ? 'Sunucuya ulaşılamadı: URL hatalı olabilir.'
        : message;
    return { ok: false, latencyMs: Date.now() - started, error: friendly };
  }
}
