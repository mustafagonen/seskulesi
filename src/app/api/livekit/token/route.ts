import { NextRequest, NextResponse } from 'next/server';
import { createLiveKitToken } from '@/lib/livekit';

export async function POST(request: NextRequest) {
  try {
    const { roomName, participantName, participantId } = await request.json();

    if (!roomName || !participantName || !participantId) {
      return NextResponse.json(
        { error: 'roomName, participantName ve participantId zorunludur' },
        { status: 400 }
      );
    }

    const token = await createLiveKitToken(roomName, participantName, participantId);
    return NextResponse.json({ token });
  } catch (error) {
    console.error('LiveKit token olusturma hatasi:', error);
    return NextResponse.json({ error: 'Token olusturulamadi' }, { status: 500 });
  }
}
