import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getExistingAdminBucket } from '@/lib/firebase-admin';
import { assertConversationMember, assertRoomAccess } from '@/lib/messages/guard';
import {
  isAllowedAttachment,
  kindFromMime,
  publicStorageUrl,
  sanitizeFileName,
} from '@/lib/messages/attachments';
import { saveAttachmentBlob } from '@/lib/messages/blob-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }

  const conversationId = String(form.get('conversationId') || '').trim();
  const roomId = String(form.get('roomId') || '').trim();
  const file = form.get('file');
  const userId = session.user.id || session.user.email || '';

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Dosya eksik.' }, { status: 400, headers: NO_STORE });
  }

  const name = sanitizeFileName(file.name || String(form.get('name') || 'dosya'));
  const mime = (file.type || String(form.get('mime') || 'application/octet-stream')).split(';')[0].trim();
  const kind = kindFromMime(mime, name);
  const invalid = isAllowedAttachment({ type: mime, name, size: file.size });
  if (invalid || !kind) {
    return NextResponse.json({ error: invalid || 'Bu dosya türü desteklenmiyor.' }, { status: 400, headers: NO_STORE });
  }

  if (roomId) {
    const access = await assertRoomAccess(roomId, userId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: 403, headers: NO_STORE });
    }
  } else {
    const member = await assertConversationMember(conversationId, userId, session.user.email);
    if (!member.ok) {
      return NextResponse.json({ error: member.error }, { status: 403, headers: NO_STORE });
    }
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const bucket = await getExistingAdminBucket();

    if (bucket) {
      const { randomUUID } = await import('crypto');
      const token = randomUUID();
      const prefix = roomId ? `room/${roomId}/${userId}` : `dm/${conversationId}/${userId}`;
      const path = `${prefix}/${Date.now()}_${randomUUID().slice(0, 8)}_${name}`;
      await bucket.file(path).save(buffer, {
        resumable: false,
        contentType: mime,
        metadata: {
          contentType: mime,
          metadata: { firebaseStorageDownloadTokens: token },
        },
      });
      return NextResponse.json({
        attachment: {
          url: publicStorageUrl(bucket.name, path, token),
          path,
          name,
          size: file.size,
          mime,
          kind,
        },
      }, { headers: NO_STORE });
    }

    const stored = await saveAttachmentBlob({
      buffer,
      name,
      mime,
      kind,
      createdBy: userId,
      roomId: roomId || undefined,
      conversationId: conversationId || undefined,
    });

    return NextResponse.json({
      attachment: {
        url: stored.url,
        path: `blob/${stored.id}`,
        name,
        size: file.size,
        mime,
        kind,
      },
    }, { headers: NO_STORE });
  } catch (err) {
    console.error('[messages] ingest', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Dosya yazılamadı.' },
      { status: 500, headers: NO_STORE },
    );
  }
}
