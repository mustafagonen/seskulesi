import { NextRequest, NextResponse } from 'next/server';
import { createLiveKitToken } from '@/lib/livekit';
import { adminDb } from '@/lib/firebase-admin';
import { guardFirestore } from '@/lib/system-settings';

export async function POST(request: NextRequest) {
  try {
    const { roomName, participantName, participantId } = await request.json();

    if (!roomName || !participantName || !participantId) {
      return NextResponse.json(
        { error: 'roomName, participantName ve participantId zorunludur' },
        { status: 400 }
      );
    }

    // 1. Kick Kontrolü (Kullanıcı bu odadan atılmış mı?)
    if (adminDb) {
      try {
        // Kick kaydı ve oda dokümanı birbirinden bağımsız — paralel oku (daha hızlı bağlantı).
        // Süre sınırlı: kota doluyken SDK'nın yeniden denemeleri bağlantıyı bekletmesin.
        const [kickSnap, roomSnap] = await guardFirestore(Promise.all([
          adminDb.collection('roomKicks').doc(`${roomName}_${participantId}`).get(),
          adminDb.collection('rooms').where('id', '==', roomName).limit(1).get(),
        ]));
        if (kickSnap.exists) {
          return NextResponse.json(
            { error: 'Bu odadan bir yetkili tarafından çıkarıldınız (Kick).', isKicked: true },
            { status: 403 }
          );
        }

        // 2. Harbiş Rolü Kontrolü (Oda yasağı var mı?)
        if (!roomSnap.empty) {
          const rData = roomSnap.docs[0].data();
          if (rData.towerId) {
            const memberSnap = await guardFirestore(adminDb.collection('towerMembers').doc(`${rData.towerId}_${participantId}`).get());
            if (memberSnap.exists && memberSnap.data()?.role === 'harbis') {
              return NextResponse.json(
                { error: 'Harbiş rolünde olduğunuz için sesli odalara girişiniz yasaklandı.', isBanned: true },
                { status: 403 }
              );
            }
          }
        }
      } catch (dbErr) {
        console.warn('LiveKit token DB check error:', dbErr);
      }
    }

    const { token, url } = await createLiveKitToken(roomName, participantName, participantId);
    return NextResponse.json({ token, url }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('LiveKit token olusturma hatasi:', error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Token olusturulamadi',
    }, { status: 500 });
  }
}
