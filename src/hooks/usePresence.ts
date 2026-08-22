'use client';

import { useEffect, useRef } from 'react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';

const IDLE_TIMEOUT = 5 * 60 * 1000; // 5 minutes
const HEARTBEAT_INTERVAL = 2 * 60 * 1000; // 2 minutes

export function usePresence() {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email;
  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as any)?.isGuest;
  const idleTimer = useRef<NodeJS.Timeout | null>(null);
  const heartbeatTimer = useRef<NodeJS.Timeout | null>(null);
  const lastStatus = useRef<string | null>(null);

  const updateStatus = async (status: 'online' | 'away' | 'offline' | 'spy') => {
    // Misafir kullanıcılar için Firestore'da profil yok, güncelleme yapma
    if (!userId || isGuest || lastStatus.current === status) return;
    
    try {
      const userRef = doc(db, 'users', userId);
      
      const updateData: any = {
        lastSeen: serverTimestamp(),
      };

      // Only auto-update status if they aren't in 'spy' mode
      if (lastStatus.current !== 'spy') {
          updateData.status = status;
      }

      await updateDoc(userRef, updateData);
      lastStatus.current = status;
    } catch (err) {
      // Sessizce geç — döküman yoksa (yeni kullanıcı) crash olmaz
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
    
    // If we were away/offline, go back to online
    if (lastStatus.current === 'away') {
      updateStatus('online');
    }

    idleTimer.current = setTimeout(() => {
      updateStatus('away');
    }, IDLE_TIMEOUT);
  };

  useEffect(() => {
    // Misafir kullanıcılar için presence tracking gerekmez
    if (!userId || isGuest) return;

    // Initial Online
    updateStatus('online');

    // Heartbeat for lastSeen
    heartbeatTimer.current = setInterval(() => {
      if (userId && !isGuest) {
        const userRef = doc(db, 'users', userId);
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

