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
  const idleTimer = useRef<NodeJS.Timeout | null>(null);
  const heartbeatTimer = useRef<NodeJS.Timeout | null>(null);
  const lastStatus = useRef<string | null>(null);

  const updateStatus = async (status: 'online' | 'away' | 'offline' | 'spy') => {
    if (!userId || lastStatus.current === status) return;
    
    try {
      const userRef = doc(db, 'users', userId);
      // NOTE: We only update 'status' if it's not 'spy' (because spy is manual)
      // Actually, if a user is manual 'spy', we shouldn't auto-set them to 'online'
      // But we should track their 'lastSeen'
      
      const updateData: any = {
        lastSeen: serverTimestamp(),
      };

      // Only auto-update status if they aren't in 'spy' mode
      // We'll trust the database value for 'spy'
      if (lastStatus.current !== 'spy') {
          updateData.status = status;
      }

      await updateDoc(userRef, updateData);
      lastStatus.current = status;
    } catch (err) {
      console.error('[Presence] Error updating status:', err);
    }
  };

  const resetIdleTimer = () => {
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
    if (!userId) return;

    // Initial Online
    updateStatus('online');

    // Heartbeat for lastSeen
    heartbeatTimer.current = setInterval(() => {
      if (userId) {
        const userRef = doc(db, 'users', userId);
        updateDoc(userRef, { lastSeen: serverTimestamp() }).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL);

    // Activity Listeners
    window.addEventListener('mousemove', resetIdleTimer);
    window.addEventListener('keydown', resetIdleTimer);
    window.addEventListener('click', resetIdleTimer);
    window.addEventListener('scroll', resetIdleTimer);

    resetIdleTimer();

    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (heartbeatTimer.current) clearInterval(heartbeatTimer.current);
      window.removeEventListener('mousemove', resetIdleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('click', resetIdleTimer);
      window.removeEventListener('scroll', resetIdleTimer);
      
      // We don't set 'offline' here because refresh/tab close would trigger it too often
      // We rely on 'lastSeen' threshold for offline detection in the UI
    };
  }, [userId]);
}
