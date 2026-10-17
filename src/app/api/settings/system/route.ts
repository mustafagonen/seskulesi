import { NextRequest, NextResponse } from 'next/server';
import { requireSuperCommander } from '@/lib/admin-guard';
import {
  getSettingsOverview,
  writeSection,
  SettingsValidationError,
  SECTION_KEYS,
  type SectionKey,
  type SettingsSections,
} from '@/lib/system-settings';
import { isRootCommander } from '@/lib/roles';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Tüm bölümlerin maskelenmiş görünümü + çekirdek env durumu + denetim günlüğü. */
export async function GET() {
  const auth = await requireSuperCommander();
  if (!auth.ok) return auth.response;

  try {
    return NextResponse.json(await getSettingsOverview(), { headers: NO_STORE });
  } catch (error) {
    console.error('[settings/system] okuma hatası:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Sistem ayarları okunamadı.' },
      { status: 503, headers: NO_STORE }
    );
  }
}

interface PutBody {
  section?: string;
  data?: Record<string, unknown>;
  clearSecrets?: string[];
}

/** Tek bir bölümü kaydeder: { section, data, clearSecrets? } */
export async function PUT(request: NextRequest) {
  const auth = await requireSuperCommander();
  if (!auth.ok) return auth.response;

  let body: PutBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek gövdesi.' }, { status: 400, headers: NO_STORE });
  }

  const section = body.section as SectionKey | undefined;
  if (!section || !SECTION_KEYS.includes(section)) {
    return NextResponse.json({ error: 'Bilinmeyen ayar bölümü.' }, { status: 400, headers: NO_STORE });
  }
  if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
    return NextResponse.json({ error: 'Ayar verisi eksik.' }, { status: 400, headers: NO_STORE });
  }

  // Kendi yetkini kaldırma koruması: kök dışındaki bir süper komutan kendini listeden çıkaramaz.
  if (section === 'access' && !isRootCommander(auth.ctx.email)) {
    const emails = Array.isArray(body.data.superCommanderEmails)
      ? (body.data.superCommanderEmails as unknown[]).map(e => String(e).trim().toLowerCase())
      : [];
    if (!emails.includes(auth.ctx.email)) {
      return NextResponse.json(
        { error: 'Kendi süper komutan yetkinizi kaldıramazsınız. Bu işlemi kök komutan yapmalıdır.' },
        { status: 400, headers: NO_STORE }
      );
    }
  }

  try {
    const record = await writeSection(
      section,
      body.data as Partial<SettingsSections[typeof section]>,
      auth.ctx.email,
      { clearSecrets: Array.isArray(body.clearSecrets) ? body.clearSecrets.map(String) : [] }
    );
    // Gizli alanları yanıtta göstermeden güncel genel görünümü döndür
    const overview = await getSettingsOverview();
    return NextResponse.json({ success: true, updatedAt: record.updatedAt, overview }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof SettingsValidationError) {
      return NextResponse.json({ error: error.message, field: error.field }, { status: 400, headers: NO_STORE });
    }
    console.error(`[settings/system] "${section}" kaydedilemedi:`, error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Ayarlar kaydedilemedi.' },
      { status: 500, headers: NO_STORE }
    );
  }
}
