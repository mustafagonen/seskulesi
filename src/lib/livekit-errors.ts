/**
 * LiveKit hatalarını kullanıcının anlayacağı dile çevirir.
 * Hem sunucuda (bağlantı testi) hem tarayıcıda (odaya bağlanamama) kullanılır.
 */
export interface LiveKitProblem {
  kind: 'quota' | 'auth' | 'unknown';
  message: string;
}

export function describeLiveKitRejection(status: number, body: string): LiveKitProblem | null {
  if (status === 429 || /limit exceeded|quota/i.test(body)) {
    return {
      kind: 'quota',
      message: 'LiveKit hesabının bağlantı dakikası kotası doldu. Sistem Ayarları\'ndan yeni bir LiveKit hesabı girilmeli.',
    };
  }
  if (status === 401 || status === 403) {
    return { kind: 'auth', message: 'LiveKit kimlik doğrulaması başarısız: API Key veya API Secret hatalı.' };
  }
  return null;
}

/**
 * Odaya katılmadan, verilen token'ın sunucuca kabul edilip edilmediğini sorar.
 * Sorun yoksa (ya da sebep anlaşılamadıysa) null döner.
 */
export async function probeLiveKit(url: string, token: string): Promise<LiveKitProblem | null> {
  const base = url.replace(/^ws/i, 'http').replace(/\/+$/, '');
  const res = await fetch(`${base}/rtc/validate?access_token=${encodeURIComponent(token)}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (res.ok) return null;
  return describeLiveKitRejection(res.status, await res.text().catch(() => ''));
}
