import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { assertConversationMember, assertRoomAccess } from '@/lib/messages/guard';
import { deleteAttachmentBlobs } from '@/lib/messages/blob-store';
import type { MessageAttachment } from '@/types';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  }

  let body: { roomId?: string; conversationId?: string; attachments?: MessageAttachment[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }

  const roomId = (body.roomId || '').trim();
  const conversationId = (body.conversationId || '').trim();
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  const userId = session.user.id || session.user.email || '';

  if (!attachments.length) {
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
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

  await deleteAttachmentBlobs(attachments);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
