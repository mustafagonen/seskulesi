'use client';

import { useSession } from 'next-auth/react';
import {
  collection, deleteDoc, doc, getDoc, getDocs, increment, query,
  serverTimestamp, setDoc, updateDoc, where
} from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '@/lib/firebase';
import type { Room, Tower, TowerMember, TowerRole } from '@/types';

interface Options {
  towerId: string | null | undefined;
  tower: Tower | null;
  rooms: Room[];
}

/**
 * Kule içi moderasyon aksiyonları (odadan atma, ceza, kuleden çıkarma,
 * oda/bahçe silme, oda gizliliği). Eski Sidebar'daki mantığın birebir taşınmış hali.
 */
export function useTowerModeration({ towerId, tower, rooms }: Options) {
  const { data: session } = useSession();

  const kickParticipant = async (identity: string, roomId?: string | null) => {
    if (!towerId || !roomId) return;
    try {
      const res = await fetch('/api/livekit/kick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomName: roomId, participantIdentity: identity, towerId }),
      });
      if (res.ok) {
        // Firestore'a kick kaydı yaz (tekrar girişi engellemek ve af mekanizması için)
        try {
          if (!db) throw new Error('Firestore is not configured.');
          await setDoc(doc(db, 'roomKicks', `${roomId}_${identity}`), {
            id: `${roomId}_${identity}`,
            roomId,
            roomName: rooms.find(r => r.id === roomId)?.name || 'Sesli Oda',
            towerId,
            towerName: tower?.name || 'Kule',
            userId: identity,
            kickedBy: session?.user?.id || session?.user?.email || '',
            kickedByName: session?.user?.nickname || session?.user?.name || 'Yetkili',
            kickedAt: serverTimestamp(),
          }, { merge: true });
        } catch (dbErr) {
          console.warn('Room kick record error:', dbErr);
        }
        toast.success('Kullanıcı odadan atıldı.');
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Kullanıcı atılamadı.');
      }
    } catch {
      toast.error('Bir hata oluştu.');
    }
  };

  const punish = async (
    targetUserId: string,
    newRole: TowerRole,
    durationHours: number | null = null,
    roomId?: string | null
  ) => {
    if (!towerId) return;
    try {
      if (!db) throw new Error('Firestore is not configured.');
      const memberRef = doc(db, 'towerMembers', `${towerId}_${targetUserId}`);
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        toast.error('Kullanıcı kule üyesi olarak bulunamadı.');
        return;
      }

      const mData = memberSnap.data() as TowerMember;
      const updates: Record<string, unknown> = { role: newRole };

      if (newRole === 'sefil' || newRole === 'harbis') {
        updates.originalRole = mData.role === 'sefil' || mData.role === 'harbis' ? mData.originalRole : mData.role;
        if (durationHours) {
          const end = new Date();
          end.setHours(end.getHours() + durationHours);
          updates.punishmentEnd = end;
        } else {
          updates.punishmentEnd = null;
        }
      } else {
        updates.originalRole = newRole;
        updates.punishmentEnd = null;
      }

      await updateDoc(memberRef, updates);

      if (newRole === 'harbis') {
        await kickParticipant(targetUserId, roomId);
      } else if (newRole !== 'sefil') {
        if (roomId) deleteDoc(doc(db, 'roomKicks', `${roomId}_${targetUserId}`)).catch(() => {});
        deleteDoc(doc(db, 'amnestyRequests', `amnesty_${towerId}_${targetUserId}`)).catch(() => {});
      }

      if (newRole === 'sefil') toast.success('Kullanıcıya Sefil (Susturma) cezası verildi.');
      else if (newRole === 'harbis') toast.success('Kullanıcıya Harbiş (Oda Yasağı) cezası verildi ve odadan atıldı.');
      else toast.success('Ceza kaldırıldı.');
    } catch (e) {
      console.error('Ceza işlemi hatası:', e);
      toast.error('Ceza işlemi uygulanamadı.');
    }
  };

  const removeFromTower = async (targetUserId: string, roomId?: string | null) => {
    if (!towerId) return;
    try {
      if (!db) throw new Error('Firestore is not configured.');
      await deleteDoc(doc(db, 'towerMembers', `${towerId}_${targetUserId}`));
      const tSnap = await getDocs(query(collection(db, 'towers'), where('id', '==', towerId)));
      if (!tSnap.empty) await updateDoc(tSnap.docs[0].ref, { memberCount: increment(-1) });
      await kickParticipant(targetUserId, roomId);
      toast.success('Kullanıcı kuleden çıkarıldı.');
    } catch (e) {
      console.error('Kuleden çıkarma hatası:', e);
      toast.error('Kullanıcı kuleden çıkarılamadı.');
    }
  };

  const deleteRoom = async (roomId: string) => {
    try {
      if (!db) throw new Error('Firestore is not configured.');
      await deleteDoc(doc(db, 'rooms', roomId));
      if (towerId) {
        const towerSnap = await getDocs(query(collection(db, 'towers'), where('id', '==', towerId)));
        if (!towerSnap.empty) await updateDoc(towerSnap.docs[0].ref, { roomCount: increment(-1) });
      }
      toast.success('Oda başarıyla silindi.');
    } catch (e) {
      console.error('Oda silinemedi:', e);
      toast.error('Oda silinemedi.');
    }
  };

  const deleteGarden = async (gardenId: string) => {
    try {
      if (!db) throw new Error('Firestore is not configured.');
      await deleteDoc(doc(db, 'innerGardens', gardenId));
      toast.success('İç bahçe silindi.');
    } catch (e) {
      console.error('İç bahçe silinemedi:', e);
      toast.error('İç bahçe silinemedi.');
    }
  };

  const toggleRoomPublic = async (targetRoom: Room) => {
    try {
      if (!db) throw new Error('Firestore is not configured.');
      await updateDoc(doc(db, 'rooms', targetRoom.id), { isPublic: !targetRoom.isPublic });
      toast.success(targetRoom.isPublic ? 'Oda özel yapıldı.' : 'Oda herkese açıldı.');
    } catch (e) {
      console.error('Oda gizliliği değiştirilemedi:', e);
      toast.error('Gizlilik ayarlanamadı.');
    }
  };

  return { kickParticipant, punish, removeFromTower, deleteRoom, deleteGarden, toggleRoomPublic };
}
