import { NextRequest, NextResponse } from 'next/server';
import { RoomServiceClient } from 'livekit-server-sdk';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { hasPermission } from '@/lib/roles';
import type { TowerRole } from '@/types';

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Kimlik dogrulama gerekli' }, { status: 401 });
    }

    const { roomName, participantIdentity, towerId } = await request.json();

    if (!roomName || !participantIdentity || !towerId) {
      return NextResponse.json(
        { error: 'roomName, participantIdentity ve towerId zorunludur' },
        { status: 400 }
      );
    }

    // Yetki kontrolu: Istek sahibinin rolunu Firestore'dan al
    const userId = session.user.id || session.user.email || '';
    const memberId = `${towerId}_${userId}`;
    const memberRef = adminDb.collection('towerMembers').doc(memberId);
    const memberSnap = await memberRef.get();

    if (!memberSnap.exists) {
      return NextResponse.json({ error: 'Bu kulede uyeliginiz bulunmuyor' }, { status: 403 });
    }

    const memberData = memberSnap.data();
    const actorRole = memberData?.role as TowerRole;
    const actorEmail = session.user.email;

    if (!hasPermission(actorRole, 'kick', actorEmail)) {
      return NextResponse.json(
        { error: 'Bu islem icin yetkiniz yok. Komutan veya uzeri rol gerekli.' },
        { status: 403 }
      );
    }

    // LiveKit'ten katilimciyi kaldir
    const livekitUrl = process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL || '';
    const apiKey = process.env.LIVEKIT_API_KEY!;
    const apiSecret = process.env.LIVEKIT_API_SECRET!;

    const roomService = new RoomServiceClient(livekitUrl, apiKey, apiSecret);
    await roomService.removeParticipant(roomName, participantIdentity);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Kick hatasi:', error);
    return NextResponse.json({ error: 'Kullanici odadan atilamadi' }, { status: 500 });
  }
}
