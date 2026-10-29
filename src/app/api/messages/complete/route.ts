import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAdminBucket } from '@/lib/firebase-admin';
import { assertConversationMember, assertRoomAccess } from '@/lib/messages/guard';
import { kindFromMime, publicStorageUrl } from '@/lib/messages/attachments';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  }

  const bucket = getAdminBucket();
  if (!bucket) {
    return NextResponse.json({ error: 'Dosya deposu henüz hazır değil.' }, { status: 503, headers: NO_STORE });
  }

  let body: { conversationId?: string; roomId?: string; path?: string; token?: string; name?: string; mime?: string; size?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }

  const conversationId = (body.conversationId || '').trim();
  const roomId = (body.roomId || '').trim();
  const path = (body.path || '').trim();
  const token = (body.token || '').trim();
  const userId = session.user.id || session.user.email || '';

  if (roomId) {
    if (!path.startsWith(`room/${roomId}/${userId}/`) || !token) {
      return NextResponse.json({ error: 'Geçersiz dosya yolu.' }, { status: 400, headers: NO_STORE });
    }
    const access = await assertRoomAccess(roomId, userId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: 403, headers: NO_STORE });
    }
  } else {
    if (!path.startsWith(`dm/${conversationId}/${userId}/`) || !token) {
      return NextResponse.json({ error: 'Geçersiz dosya yolu.' }, { status: 400, headers: NO_STORE });
    }
    const member = await assertConversationMember(conversationId, userId, session.user.email);
    if (!member.ok) {
      return NextResponse.json({ error: member.error }, { status: 403, headers: NO_STORE });
    }
  }

  const file = bucket.file(path);
  const [exists] = await file.exists();
  if (!exists) {
    return NextResponse.json({ error: 'Dosya yüklenemedi. Tekrar dene.' }, { status: 400, headers: NO_STORE });
  }

  const mime = (body.mime || 'application/octet-stream').split(';')[0].trim();
  const kind = kindFromMime(mime, body.name || path) || 'file';

  await file.setMetadata({
    contentType: mime,
    metadata: { firebaseStorageDownloadTokens: token },
  });

  return NextResponse.json({
    attachment: {
      url: publicStorageUrl(bucket.name, path, token),
      path,
      name: body.name || 'dosya',
      size: Number(body.size) || 0,
      mime,
      kind,
    },
  }, { headers: NO_STORE });
}
