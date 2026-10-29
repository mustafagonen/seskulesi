import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAdminBucket } from '@/lib/firebase-admin';
import { assertConversationMember, assertRoomAccess } from '@/lib/messages/guard';
import {
  isAllowedAttachment,
  kindFromMime,
  sanitizeFileName,
} from '@/lib/messages/attachments';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

let corsReady = false;

async function ensureCors() {
  if (corsReady) return;
  const bucket = getAdminBucket();
  if (!bucket) return;
  try {
    await bucket.setCorsConfiguration([
      {
        origin: [
          'http://localhost:3000',
          'http://127.0.0.1:3000',
          'https://seskulesi.com',
          'https://www.seskulesi.com',
          'https://seskulesi.netlify.app',
        ],
        method: ['GET', 'PUT', 'HEAD', 'OPTIONS'],
        responseHeader: ['Content-Type', 'Content-Length', 'x-goog-resumable'],
        maxAgeSeconds: 3600,
      },
    ]);
    corsReady = true;
  } catch (err) {
    console.warn('[messages] storage CORS ayarlanamadı:', err);
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  }

  const bucket = getAdminBucket();
  if (!bucket) {
    return NextResponse.json({ error: 'Dosya deposu henüz hazır değil.' }, { status: 503, headers: NO_STORE });
  }

  let body: { conversationId?: string; roomId?: string; fileName?: string; contentType?: string; size?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }

  const conversationId = (body.conversationId || '').trim();
  const roomId = (body.roomId || '').trim();
  const fileName = sanitizeFileName(body.fileName || 'dosya');
  const contentType = (body.contentType || 'application/octet-stream').split(';')[0].trim();
  const size = Number(body.size) || 0;
  const kind = kindFromMime(contentType, fileName);
  const invalid = isAllowedAttachment({ type: contentType, name: fileName, size });
  if (invalid || !kind) {
    return NextResponse.json({ error: invalid || 'Bu dosya türü desteklenmiyor.' }, { status: 400, headers: NO_STORE });
  }

  const userId = session.user.id || session.user.email || '';
  let prefix: string;
  if (roomId) {
    const access = await assertRoomAccess(roomId, userId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: 403, headers: NO_STORE });
    }
    prefix = `room/${roomId}/${userId}`;
  } else {
    const member = await assertConversationMember(conversationId, userId, session.user.email);
    if (!member.ok) {
      return NextResponse.json({ error: member.error }, { status: 403, headers: NO_STORE });
    }
    prefix = `dm/${conversationId}/${userId}`;
  }

  await ensureCors();

  const token = randomUUID();
  const path = `${prefix}/${Date.now()}_${randomUUID().slice(0, 8)}_${fileName}`;
  const file = bucket.file(path);

  const [uploadUrl] = await file.getSignedUrl({
    version: 'v4',
    action: 'write',
    expires: Date.now() + 15 * 60 * 1000,
    contentType,
  });

  return NextResponse.json({
    uploadUrl,
    path,
    token,
    kind,
    name: fileName,
    mime: contentType,
    size,
  }, { headers: NO_STORE });
}
