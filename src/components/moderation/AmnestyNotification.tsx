'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert, Check, X, Bell, User, Clock } from 'lucide-react';
import { db } from '@/lib/firebase';
import {
  collection, query, where, onSnapshot, doc, updateDoc, deleteDoc, serverTimestamp, getDoc, getDocs
} from 'firebase/firestore';
import { useSession } from 'next-auth/react';
import { useTower } from '@/providers/TowerProvider';
import { isSuper, hasPermission, getRoleLabel } from '@/lib/roles';
import type { AmnestyRequest, TowerRole, TowerMember } from '@/types';
import { playNotificationSound } from '@/lib/audio';
import { toast } from 'sonner';

export function AmnestyNotification() {
  const { data: session } = useSession();
  const { activeTowerId } = useTower();
  const [requests, setRequests] = useState<AmnestyRequest[]>([]);
  const [currentUserMember, setCurrentUserMember] = useState<TowerMember | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const prevCountRef = useRef<number>(0);

  const userId = session?.user?.id || session?.user?.email || '';
  const userEmail = session?.user?.email;
  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as { isGuest?: boolean } | undefined)?.isGuest;
  const userIsSuper = isSuper(userEmail);

  // Aktif kuledeki üyelik rolünü dinle
  useEffect(() => {
    if (!db) return;
    const firestore = db;
    if (!activeTowerId || !userId || isGuest) {
      setCurrentUserMember(null);
      return;
    }

    const memberId = `${activeTowerId}_${userId}`;
    const unsub = onSnapshot(doc(firestore, 'towerMembers', memberId), (snap) => {
      if (snap.exists()) {
        setCurrentUserMember(snap.data() as TowerMember);
      } else {
        setCurrentUserMember(null);
      }
    });

    return () => unsub();
  }, [activeTowerId, userId]);

  const canModerate = userIsSuper || (
    currentUserMember && (
      currentUserMember.role === 'founder' ||
      currentUserMember.role === 'commander' ||
      hasPermission(currentUserMember.role, 'punish', userEmail)
    )
  );

  // Bekleyen af taleplerini gerçek zamanlı dinle
  useEffect(() => {
    if (!db) return;
    const firestore = db;
    if (!canModerate || !activeTowerId) {
      setRequests([]);
      return;
    }

    const q = query(
      collection(firestore, 'amnestyRequests'),
      where('towerId', '==', activeTowerId),
      where('status', '==', 'pending')
    );

    const unsub = onSnapshot(q, (snap) => {
      const pending = snap.docs.map(d => ({ ...d.data(), id: d.id } as AmnestyRequest));
      
      // Yeni bir af talebi geldiyse bildirim sesi çal
      if (pending.length > prevCountRef.current && pending.length > 0) {
        try {
          playNotificationSound();
        } catch {
          // Audio autoplay restrictions
        }
      }
      prevCountRef.current = pending.length;
      setRequests(pending);
    });

    return () => unsub();
  }, [canModerate, activeTowerId]);

  if (!canModerate || requests.length === 0) return null;

  // Af Talebini Kabul Et (Cezayı Kaldır)
  const handleApprove = async (req: AmnestyRequest) => {
    if (!db) return;
    const firestore = db;
    setProcessingId(req.id);
    try {
      // 1. Kule üyesi rolünü eski rolüne veya cadet'e döndür
      const memberId = `${req.towerId}_${req.userId}`;
      const memberRef = doc(firestore, 'towerMembers', memberId);
      const memberSnap = await getDoc(memberRef);

      if (memberSnap.exists()) {
        const mData = memberSnap.data() as TowerMember;
        const targetRole: TowerRole = (mData.originalRole && mData.originalRole !== 'harbis' && mData.originalRole !== 'sefil')
          ? mData.originalRole
          : 'cadet';

        await updateDoc(memberRef, {
          role: targetRole,
          punishmentEnd: null,
        });
      }

      // 2. Kuleye ait tüm room kick kayıtlarını temizle
      try {
        const kicksQuery = query(
          collection(firestore, 'roomKicks'),
          where('towerId', '==', req.towerId),
          where('userId', '==', req.userId)
        );
        const kicksSnap = await getDocs(kicksQuery);
        kicksSnap.docs.forEach(d => deleteDoc(d.ref).catch(() => {}));
      } catch (kickErr) {
        console.warn('Room kick cleanup error:', kickErr);
      }

      // 3. Af talebini approved olarak güncelle
      const requestRef = doc(firestore, 'amnestyRequests', req.id);
      await updateDoc(requestRef, {
        status: 'approved',
        reviewedBy: userId,
        reviewedByName: session?.user?.nickname || session?.user?.name || 'Yetkili',
        reviewedAt: serverTimestamp(),
      });

      toast.success(`${req.userName || 'Kullanıcı'} kullanıcısının cezası affedildi!`);
    } catch (err) {
      console.error('Af onaylama hatası:', err);
      toast.error('İşlem tamamlanamadı.');
    } finally {
      setProcessingId(null);
    }
  };

  // Af Talebini Reddet
  const handleReject = async (req: AmnestyRequest) => {
    if (!db) return;
    const firestore = db;
    setProcessingId(req.id);
    try {
      const requestRef = doc(firestore, 'amnestyRequests', req.id);
      await updateDoc(requestRef, {
        status: 'rejected',
        reviewedBy: userId,
        reviewedByName: session?.user?.nickname || session?.user?.name || 'Yetkili',
        reviewedAt: serverTimestamp(),
      });

      toast.info(`${req.userName || 'Kullanıcı'} kullanıcısının af talebi reddedildi.`);
    } catch (err) {
      console.error('Af reddetme hatası:', err);
      toast.error('İşlem tamamlanamadı.');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 18,
      right: 18,
      zIndex: 9999,
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
      maxWidth: 360,
      width: '100%',
      pointerEvents: 'none',
    }}>
      <AnimatePresence>
        {requests.map((req) => (
          <motion.div
            key={req.id}
            initial={{ opacity: 0, x: 40, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            style={{
              pointerEvents: 'auto',
              background: 'rgba(28, 25, 23, 0.96)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              borderRadius: 18,
              padding: '14px 16px',
              boxShadow: '0 16px 40px rgba(0,0,0,0.6), 0 0 20px rgba(245,158,11,0.15)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Başlık ve Kullanıcı */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 8,
                  background: 'rgba(245, 158, 11, 0.15)',
                  color: 'var(--accent-primary)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <ShieldAlert size={16} />
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    Af Talebi
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {req.userName}
                  </div>
                </div>
              </div>

              <div style={{
                fontSize: 10,
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: 6,
                background: 'rgba(239,68,68,0.15)',
                color: '#ef4444',
                border: '1px solid rgba(239,68,68,0.25)',
              }}>
                {req.userRole === 'harbis' ? 'Harbiş' : req.userRole === 'sefil' ? 'Sefil' : 'Kick'}
              </div>
            </div>

            {/* Açıklama / Mesaj */}
            {req.reason && (
              <div style={{
                fontSize: 12,
                color: 'var(--text-secondary)',
                lineHeight: 1.4,
                marginBottom: 12,
                background: 'var(--bg-elevated)',
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border-subtle)',
                fontStyle: 'italic',
              }}>
                &quot;{req.reason}&quot;
              </div>
            )}

            {/* Aksiyon Butonları */}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => handleReject(req)}
                disabled={processingId === req.id}
                className="btn btn-ghost"
                style={{
                  flex: 1,
                  height: 34,
                  fontSize: 12,
                  fontWeight: 700,
                  borderRadius: 10,
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                <X size={14} /> Reddet
              </button>

              <button
                onClick={() => handleApprove(req)}
                disabled={processingId === req.id}
                style={{
                  flex: 1.4,
                  height: 34,
                  fontSize: 12,
                  fontWeight: 800,
                  borderRadius: 10,
                  background: 'var(--color-success)',
                  color: '#fff',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  boxShadow: '0 4px 12px rgba(34,197,94,0.3)',
                  transition: 'transform 0.15s, opacity 0.15s',
                }}
              >
                <Check size={15} /> Affet & Kaldır
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
