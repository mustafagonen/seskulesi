import { adminDb } from '@/lib/firebase-admin';

export async function assertRoomAccess(
  roomId: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!adminDb) return { ok: false, error: 'Depolama şu an kullanılamıyor.' };
  if (!roomId || roomId.length > 80) return { ok: false, error: 'Geçersiz oda.' };

  const direct = await adminDb.collection('rooms').doc(roomId).get();
  let exists = direct.exists;
  if (!exists) {
    const byField = await adminDb.collection('rooms').where('id', '==', roomId).limit(1).get();
    exists = !byField.empty;
  }
  if (!exists) return { ok: false, error: 'Oda bulunamadı.' };

  if (userId) {
    const kick = await adminDb.collection('roomKicks').doc(`${roomId}_${userId}`).get();
    if (kick.exists) return { ok: false, error: 'Bu odadan uzaklaştırıldın.' };
  }

  return { ok: true };
}

export async function assertConversationMember(
  conversationId: string,
  userId: string,
  email?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!adminDb) return { ok: false, error: 'Depolama şu an kullanılamıyor.' };
  if (!conversationId || conversationId.length > 80) return { ok: false, error: 'Geçersiz sohbet.' };

  const snap = await adminDb.collection('conversations').doc(conversationId).get();
  if (!snap.exists) return { ok: false, error: 'Sohbet bulunamadı.' };

  const participants = Array.isArray(snap.data()?.participants) ? snap.data()!.participants as string[] : [];
  const ids = [userId, email].filter(Boolean) as string[];
  if (!ids.some((id) => participants.includes(id))) {
    return { ok: false, error: 'Bu sohbete dosya ekleyemezsin.' };
  }
  return { ok: true };
}
