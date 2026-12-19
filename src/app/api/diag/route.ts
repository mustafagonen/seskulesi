import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.id) {
      return NextResponse.json({ 
        message: 'Oturum açılmamış.', 
        session 
      }, { status: 401 });
    }

    const email = session.user.email;
    const userId = session.user.id;
    
    // Check Firestore directly via Admin SDK
    let dbProfile = null;
    const searchId = email || userId;
    
    if (adminDb) {
      // 1. Try by current session ID
      const docRef = adminDb.collection('users').doc(userId);
      const snap = await docRef.get();
      
      if (snap.exists) {
        dbProfile = { id: snap.id, ...snap.data() };
      } else if (email) {
        // 2. Try by email directly
        const emailDocRef = adminDb.collection('users').doc(email);
        const emailSnap = await emailDocRef.get();
        if (emailSnap.exists) {
          dbProfile = { id: emailSnap.id, ...emailSnap.data() };
        } else {
          // 3. Try query
          const q = await adminDb.collection('users').where('email', '==', email).limit(1).get();
          if (!q.empty) {
            dbProfile = { id: q.docs[0].id, ...q.docs[0].data() };
          }
        }
      }
    }

    return NextResponse.json({
      timestamp: new Date().toISOString(),
      session: {
        user: session.user,
        expires: session.expires
      },
      dbProfile: dbProfile || 'VERITABANINDA DOKUMAN BULUNAMADI',
      adminDbStatus: adminDb ? 'CONNECTED' : 'NOT CONNECTED (Check .env)',
      debugInfo: {
        searchIdUsed: userId,
        emailUsed: email,
        stableIdCandidate: email || userId
      }
    });

  } catch (error: unknown) {
    return NextResponse.json({ 
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    }, { status: 500 });
  }
}
