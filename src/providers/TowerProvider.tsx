'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { collection, query, where, onSnapshot, orderBy, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';
import type { Tower } from '@/types';

interface TowerContextType {
  activeTowerId: string | null;
  setActiveTowerId: (id: string | null) => void;
  joinedTowers: Tower[];
  publicTowers: Tower[];
  joinTower: (towerId: string) => Promise<void>;
  leaveTower: (towerId: string) => Promise<void>;
  loading: boolean;
}

const TowerContext = createContext<TowerContextType | undefined>(undefined);

export function TowerProvider({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const [activeTowerId, setActiveTowerId] = useState<string | null>(null);
  const [joinedTowers, setJoinedTowers] = useState<Tower[]>([]);
  const [publicTowers, setPublicTowers] = useState<Tower[]>([]);
  const [loading, setLoading] = useState(true);

  // Üyenin dahil olduğu kuleleri getir
  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }
    const firestore = db;

    if (!session?.user?.id && !session?.user?.email) {
      setJoinedTowers([]);
      setPublicTowers([]);
      setLoading(false);
      return;
    }

    const userId = session.user.id || session.user.email || '';

    // TowerMembers koleksiyonunu dinle
    const qMembers = query(
      collection(firestore, 'towerMembers'),
      where('userId', '==', userId)
    );

    let unsubTowers: (() => void) | null = null;

    const unsubMembers = onSnapshot(qMembers, (membersSnap) => {
      // Index hatasını önlemek için sıralamayı bellekte (client-side) yapıyoruz
      const memberDocs = membersSnap.docs.map(d => ({ 
        towerId: d.data().towerId, 
        joinedAt: d.data().joinedAt?.toMillis?.() || 0 
      }));
      
      const sortedMemberDocs = memberDocs.sort((a, b) => a.joinedAt - b.joinedAt);
      const towerIds = sortedMemberDocs.map(d => d.towerId);
      
      if (unsubTowers) unsubTowers();

      if (towerIds.length === 0) {
        setJoinedTowers([]);
        setLoading(false);
        return;
      }

      const qTowers = query(
        collection(firestore, 'towers'),
        where('id', 'in', towerIds.slice(0, 10))
      );

      unsubTowers = onSnapshot(qTowers, (tSnap) => {
        const towers = tSnap.docs.map(d => d.data() as Tower);
        // Ensure order matches the member joined date
        const sorted = towers.sort((a, b) => 
          towerIds.indexOf(a.id) - towerIds.indexOf(b.id)
        );
        setJoinedTowers(sorted);
        setLoading(false);
      });
    });

    return () => {
      unsubMembers();
      if (unsubTowers) unsubTowers();
    };
  // Yalnızca kullanıcı kimliği değişince yeniden abone ol; session nesnesi
  // her yenilemede (ör. pencere odağı) değişse de dinleyiciler korunur.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id, session?.user?.email]);

  // Genel kule listesini (Public) getir
  useEffect(() => {
    if (!db) return;
    const q = query(
      collection(db, 'towers'),
      where('isPublic', '==', true)
    );

    const unsub = onSnapshot(q, (snap) => {
      const towers = snap.docs.map(d => d.data() as Tower);
      setPublicTowers(towers);
    });

    return () => unsub();
  }, []);

  const joinTower = async (towerId: string) => {
    if (!session?.user?.id && !session?.user?.email) return;
    if (!db) {
      console.error('Firestore is not configured.');
      return;
    }
    const userId = session.user.id || session.user.email || '';

    try {
      // Zaten üye mi kontrol et
      const existing = joinedTowers.find(t => t.id === towerId);
      if (existing) {
        setActiveTowerId(towerId);
        return;
      }

      const { doc: fDoc, setDoc, updateDoc, increment, serverTimestamp: fTimestamp, query: fQuery, where: fWhere, getDocs: fGetDocs, collection: fCollection } = await import('firebase/firestore');
      const memberId = `${towerId}_${userId}`;

      // Liste henüz gelmemiş ya da kişi 10'dan çok kulede olabilir: var olan üyeliğin
      // rolü 'cadet'e düşmesin, üye sayısı ikinci kez artmasın.
      const { getDoc } = await import('firebase/firestore');
      if ((await getDoc(fDoc(db, 'towerMembers', memberId))).exists()) {
        setActiveTowerId(towerId);
        return;
      }

      await setDoc(fDoc(db, 'towerMembers', memberId), {
        id: memberId,
        towerId,
        userId,
        joinedAt: fTimestamp(),
        role: 'cadet',
        originalRole: 'cadet',
        email: session.user.email,
        displayName: session.user.nickname || session.user.name || 'Kullanıcı',
        nickname: session.user.nickname || '',
        photoURL: session.user.image || '',
      });
      
      // Update tower member count (Find doc by 'id' field)
      const qT = fQuery(fCollection(db, 'towers'), fWhere('id', '==', towerId));
      const tSnap = await fGetDocs(qT);
      if (!tSnap.empty) {
        await updateDoc(tSnap.docs[0].ref, {
          memberCount: increment(1)
        });
      }

      setActiveTowerId(towerId);
    } catch (e) {
      console.error('Kuleye katılma hatası:', e);
    }
  };

  const leaveTower = async (towerId: string) => {
    if (!session?.user?.id && !session?.user?.email) return;
    if (!db) {
      console.error('Firestore is not configured.');
      return;
    }
    const userId = session.user.id || session.user.email || '';

    try {
      const { getDocs, query: fQuery, where: fWhere, writeBatch, doc: fDoc, updateDoc, increment } = await import('firebase/firestore');
      const q = fQuery(
        collection(db, 'towerMembers'),
        fWhere('towerId', '==', towerId),
        fWhere('userId', '==', userId)
      );
      const snap = await getDocs(q);
      const batch = writeBatch(db);
      snap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();

      // Update tower member count
      const qT = fQuery(collection(db, 'towers'), fWhere('id', '==', towerId));
      const tSnap = await getDocs(qT);
      if (!tSnap.empty) {
        await updateDoc(tSnap.docs[0].ref, {
          memberCount: increment(-1)
        });
      }

      // Eğer ayrılan kule aktifse sıfırla
      if (activeTowerId === towerId) {
        setActiveTowerId(null);
      }
    } catch (e) {
      console.error('Kuleden ayrılma hatası:', e);
    }
  };

  return (
    <TowerContext.Provider value={{ 
      activeTowerId, 
      setActiveTowerId, 
      joinedTowers, 
      publicTowers,
      joinTower,
      leaveTower,
      loading 
    }}>
      {children}
    </TowerContext.Provider>
  );
}

export function useTower() {
  const context = useContext(TowerContext);
  if (context === undefined) {
    throw new Error('useTower must be used within a TowerProvider');
  }
  return context;
}
