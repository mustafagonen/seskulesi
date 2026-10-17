import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { isSuper } from '@/lib/roles';
import { loadSuperCommanders } from '@/lib/system-settings';

export interface SuperCommanderContext {
  email: string;
  userId: string;
}

/**
 * Sunucu tarafı yetki kapısı: yalnızca süper komutanlar (kök + veritabanındaki
 * ek liste) geçebilir. Liste her çağrıda (önbellekli) veritabanından tazelenir;
 * yani sayfadan eklenen bir yönetici en geç 30 sn içinde yetkili olur.
 */
export async function requireSuperCommander(): Promise<
  { ok: true; ctx: SuperCommanderContext } | { ok: false; response: NextResponse }
> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email || '';

  if (!session?.user) {
    return { ok: false, response: NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401 }) };
  }

  await loadSuperCommanders(); // kayıt defterini tazele
  if (!isSuper(email)) {
    return { ok: false, response: NextResponse.json({ error: 'Bu işlem için Süper Komutan yetkisi gerekir.' }, { status: 403 }) };
  }

  return { ok: true, ctx: { email: email.toLowerCase(), userId: session.user.id || email } };
}
