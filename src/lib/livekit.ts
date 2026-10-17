import { AccessToken } from 'livekit-server-sdk';
import { adminDb } from '@/lib/firebase-admin';

const LIVEKIT_SETTINGS_COLLECTION = 'systemSettings';
const LIVEKIT_SETTINGS_DOCUMENT = 'livekit';

export interface LiveKitSettings {
  url: string;
  apiKey: string;
  apiSecret: string;
}

function validateSettings(settings: Partial<LiveKitSettings>): LiveKitSettings {
  const url = settings.url?.trim();
  const apiKey = settings.apiKey?.trim();
  const apiSecret = settings.apiSecret?.trim();

  if (!url || !apiKey || !apiSecret) {
    throw new Error('LiveKit ayarları eksik. Yönetim sayfasından URL, API Key ve API Secret girin.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('LiveKit URL geçerli değil.');
  }

  if (!['wss:', 'ws:', 'https:', 'http:'].includes(parsedUrl.protocol)) {
    throw new Error('LiveKit URL ws, wss, http veya https ile başlamalıdır.');
  }

  return { url, apiKey, apiSecret };
}

export async function getLiveKitSettings(): Promise<LiveKitSettings> {
  if (adminDb) {
    const snapshot = await adminDb
      .collection(LIVEKIT_SETTINGS_COLLECTION)
      .doc(LIVEKIT_SETTINGS_DOCUMENT)
      .get();

    if (snapshot.exists) {
      return validateSettings(snapshot.data() as Partial<LiveKitSettings>);
    }
  }

  return validateSettings({
    url: process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL,
    apiKey: process.env.LIVEKIT_API_KEY,
    apiSecret: process.env.LIVEKIT_API_SECRET,
  });
}

export async function getLiveKitSettingsDraft() {
  if (!adminDb) {
    throw new Error('Firebase Admin bağlantısı yok; yönetim ayarları veritabanına kaydedilemiyor.');
  }

  const snapshot = await adminDb
    .collection(LIVEKIT_SETTINGS_COLLECTION)
    .doc(LIVEKIT_SETTINGS_DOCUMENT)
    .get();
  const settings = snapshot.exists
    ? snapshot.data() as Partial<LiveKitSettings>
    : {
        url: process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL,
        apiKey: process.env.LIVEKIT_API_KEY,
        apiSecret: process.env.LIVEKIT_API_SECRET,
      };

  return {
    url: settings.url || '',
    apiKey: settings.apiKey || '',
    hasApiSecret: Boolean(settings.apiSecret),
    isSavedInDatabase: snapshot.exists,
  };
}

export async function saveLiveKitSettings(settings: Partial<LiveKitSettings>): Promise<void> {
  if (!adminDb) {
    throw new Error('Firebase Admin bağlantısı yok; yönetim ayarları veritabanına kaydedilemiyor.');
  }

  const reference = adminDb
    .collection(LIVEKIT_SETTINGS_COLLECTION)
    .doc(LIVEKIT_SETTINGS_DOCUMENT);
  const current = await reference.get();
  const currentSettings = current.exists
    ? current.data() as Partial<LiveKitSettings>
    : {
        url: process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL,
        apiKey: process.env.LIVEKIT_API_KEY,
        apiSecret: process.env.LIVEKIT_API_SECRET,
      };

  const validated = validateSettings({
    url: settings.url,
    apiKey: settings.apiKey,
    apiSecret: settings.apiSecret || currentSettings.apiSecret,
  });

  await reference.set({
    ...validated,
    updatedAt: new Date(),
  });
}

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
