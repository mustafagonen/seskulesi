import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { assertConversationMember, assertRoomAccess } from '@/lib/messages/guard';
import type { MessageAttachment } from '@/types';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  }
  if (!adminDb) {
    return NextResponse.json({ error: 'Depolama şu an kullanılamıyor.' }, { status: 503, headers: NO_STORE });
  }

  let body: {
    roomId?: string;
    conversationId?: string;
    content?: string;
    attachments?: MessageAttachment[];
    senderName?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }

  const roomId = (body.roomId || '').trim();
  const conversationId = (body.conversationId || '').trim();
  const content = (body.content || '').trim();
  const attachments = Array.isArray(body.attachments) ? body.attachments.filter((f) => f?.url) : [];
  const userId = session.user.id || session.user.email || '';
  const senderName = (body.senderName || session.user.nickname || session.user.name || 'Kullanıcı').slice(0, 80);

  if (!content && attachments.length === 0) {
    return NextResponse.json({ error: 'Mesaj boş.' }, { status: 400, headers: NO_STORE });
  }

  if (roomId) {
    const access = await assertRoomAccess(roomId, userId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: 403, headers: NO_STORE });
    }
    await adminDb.collection('rooms').doc(roomId).collection('messages').add({
      roomId,
      senderId: userId,
      senderEmail: session.user.email || '',
      senderName,
      content,
      createdAt: new Date(),
      type: 'text',
      attachments,
    });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }

  const member = await assertConversationMember(conversationId, userId, session.user.email);
  if (!member.ok) {
    return NextResponse.json({ error: member.error }, { status: 403, headers: NO_STORE });
  }
  await adminDb.collection('conversations').doc(conversationId).collection('messages').add({
    conversationId,
    senderId: userId,
    senderName,
    content,
    createdAt: new Date(),
    read: false,
    attachments,
  });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
