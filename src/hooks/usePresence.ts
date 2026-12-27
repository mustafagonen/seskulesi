'use client';

import { useEffect, useRef } from 'react';
import { doc, updateDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';

const IDLE_TIMEOUT = 5 * 60 * 1000; // 5 minutes
const HEARTBEAT_INTERVAL = 5 * 60 * 1000; // 5 minutes
/** Bu süredir nabız atmayan üye çevrimdışı sayılır (iki atım + pay). */
export const ACTIVE_WINDOW_MS = 12 * 60 * 1000;

export function usePresence() {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email;
  const isGuest = session?.user?.id?.startsWith('guest_') || session?.user?.isGuest;
  const idleTimer = useRef<NodeJS.Timeout | null>(null);
  const heartbeatTimer = useRef<NodeJS.Timeout | null>(null);
  const currentStatusRef = useRef<string>('online');

  // Firestore'daki kullanıcının durumunu dinle
  useEffect(() => {
    if (!db || !userId || isGuest) return;
    const userRef = doc(db, 'users', userId);
    const unsub = onSnapshot(userRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.status) {
          currentStatusRef.current = data.status;
        }
      }
    });
    return () => unsub();
  }, [userId, isGuest]);

  const updateStatus = async (status: 'online' | 'away' | 'offline' | 'spy') => {
    // Misafir kullanıcılar için Firestore'da profil yok, güncelleme yapma
    if (!db || !userId || isGuest) return;
    
    // Kullanıcı manuel olarak 'spy' (görünmez) veya 'dnd' seçtiyse otomatik değiştirme
    if (currentStatusRef.current === 'spy' || currentStatusRef.current === 'dnd') {
      return;
    }
    
    if (currentStatusRef.current === status) return;

    try {
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, {
        status,
        lastSeen: serverTimestamp(),
      });
      currentStatusRef.current = status;
    } catch (err) {
      console.warn('[Presence] Status update skipped:', err);
    }
  };

  const lastActivityTime = useRef<number>(0);

  const resetIdleTimer = () => {
    const now = Date.now();
    // 10 saniyede en fazla 1 kez zamanlayıcıyı sıfırla (CPU tasarrufu)
    if (now - lastActivityTime.current < 10000 && idleTimer.current) {
      return;
    }
    lastActivityTime.current = now;

    if (idleTimer.current) clearTimeout(idleTimer.current);
    
    // Sadece 'away' durumundaysa ve kullanıcı hareket ederse tekrar 'online' yap
    if (currentStatusRef.current === 'away') {
      updateStatus('online');
    }

    idleTimer.current = setTimeout(() => {
      // Sadece 'online' durumundaysa zaman aşımında 'away' yap
      if (currentStatusRef.current === 'online') {
        updateStatus('away');
      }
    }, IDLE_TIMEOUT);
  };

  useEffect(() => {
    // Misafir kullanıcılar için presence tracking gerekmez
    if (!db || !userId || isGuest) return;
    const firestore = db;

    // Heartbeat for lastSeen
    heartbeatTimer.current = setInterval(() => {
      if (userId && !isGuest) {
        const userRef = doc(firestore, 'users', userId);
        updateDoc(userRef, { lastSeen: serverTimestamp() }).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL);

    const handleActivity = () => resetIdleTimer();

    // Activity Listeners (passive for max performance)
    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });
    window.addEventListener('click', handleActivity, { passive: true });
    window.addEventListener('scroll', handleActivity, { passive: true });

    resetIdleTimer();

    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (heartbeatTimer.current) clearInterval(heartbeatTimer.current);
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('click', handleActivity);
      window.removeEventListener('scroll', handleActivity);
    };
  }, [userId, isGuest]);
}
