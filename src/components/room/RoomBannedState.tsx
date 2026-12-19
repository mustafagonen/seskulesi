'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, AlertTriangle, Send, Clock, CheckCircle2, XCircle, ArrowLeft, RefreshCw } from 'lucide-react';
import { db } from '@/lib/firebase';
import { doc, setDoc, deleteDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import type { AmnestyRequest, TowerRole } from '@/types';
import { toast } from 'sonner';

interface RoomBannedStateProps {
  roomId: string;
  roomName: string;
  towerId: string;
  towerName: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userRole?: TowerRole;
  isKickedFromRoom?: boolean;
  onRetry: () => void;
}

export function RoomBannedState({
  roomId,
  roomName,
  towerId,
  towerName,
  userId,
  userName,
  userEmail,
  userRole = 'harbis',
  isKickedFromRoom = false,
  onRetry,
}: RoomBannedStateProps) {
  const [appealReason, setAppealReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [amnestyRequest, setAmnestyRequest] = useState<AmnestyRequest | null>(null);
  const [loadingRequest, setLoadingRequest] = useState(true);

  const requestId = `amnesty_${towerId}_${userId}`;

  // Af talebini anlık dinle (yetkili onayladığı anda canlı olarak haberimiz olsun)
  useEffect(() => {
    if (!db || !towerId || !userId) return;
    const firestore = db;

    const requestRef = doc(firestore, 'amnestyRequests', requestId);
    const unsub = onSnapshot(requestRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data() as AmnestyRequest;
        setAmnestyRequest(data);
      } else {
        setAmnestyRequest(null);
      }
      setLoadingRequest(false);
    });

    return () => unsub();
  }, [towerId, userId, requestId]);

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!db) {
      toast.error('Firebase yapılandırması kullanılamıyor.');
      return;
    }
    const firestore = db;
    setSubmitting(true);
    try {
      const requestRef = doc(firestore, 'amnestyRequests', requestId);
      await setDoc(requestRef, {
        id: requestId,
        towerId,
        towerName: towerName || 'Kule',
        roomId,
        roomName: roomName || 'Sesli Oda',
        userId,
        userName: userName || 'Kullanıcı',
        userEmail: userEmail || '',
        userRole,
        reason: appealReason.trim() || 'Kullanıcı af talep etti.',
        status: 'pending',
        createdAt: serverTimestamp(),
      });

      toast.success('Af talebiniz kule komutanlarına iletildi!');
    } catch (err) {
      console.error('Af talebi gönderme hatası:', err);
      toast.error('Talep gönderilemedi. Lütfen tekrar deneyin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAppeal = async () => {
    if (!db) return;
    const firestore = db;
    try {
      await deleteDoc(doc(firestore, 'amnestyRequests', requestId));
      toast.info('Af talebi iptal edildi.');
    } catch (err) {
      console.error('Af iptal hatası:', err);
    }
  };

  const banTitle = isKickedFromRoom
    ? 'Bu Odadan Çıkarıldınız'
    : 'Harbiş (Oda Yasağı) Cezanız Bulunuyor';

  const banDescription = isKickedFromRoom
    ? `"${roomName}" adlı odadan bir kule yetkilisi tarafından çıkarıldınız (Kick). Tekrar katılabilmek için yetkililerden af talep edebilirsiniz.`
    : `Kulede Harbiş cezanız bulunduğu için sesli odalara katılımınız engellendi. Yetkililerden cezanın kaldırılması için af talep edebilirsiniz.`;

  return (
    <div style={{
      height: '100%',
      minHeight: '80vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      background: 'radial-gradient(ellipse at center, rgba(239,68,68,0.06) 0%, var(--bg-primary) 70%)',
    }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{
          width: '100%',
          maxWidth: 480,
          background: 'var(--bg-surface)',
          border: '1px solid rgba(239, 68, 68, 0.25)',
          borderRadius: 24,
          padding: '32px 28px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* İkon */}
        <div style={{
          width: 72,
          height: 72,
          borderRadius: 20,
          background: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.25)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px',
          color: '#ef4444',
        }}>
          <Shield size={36} />
        </div>

        {/* Başlık ve Açıklama */}
        <h2 style={{
          fontFamily: 'Outfit, sans-serif',
          fontSize: '1.4rem',
          fontWeight: 800,
          color: 'var(--text-primary)',
          marginBottom: 8,
        }}>
          {banTitle}
        </h2>

        <p style={{
          fontSize: 13,
          color: 'var(--text-secondary)',
          lineHeight: 1.6,
          marginBottom: 24,
        }}>
          {banDescription}
        </p>

        {/* Kule & Oda Bilgi Etiketi */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: '8px 16px',
          borderRadius: 12,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-subtle)',
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--text-muted)',
          marginBottom: 24,
        }}>
          <span>🏰 {towerName}</span>
          <span>•</span>
          <span>🔊 {roomName}</span>
        </div>

        {/* Af Durumu & Form Bölümü */}
        <AnimatePresence mode="wait">
          {loadingRequest ? (
            <div style={{ padding: '20px 0', display: 'flex', justifyContent: 'center' }}>
              <RefreshCw className="animate-spin" size={20} color="var(--text-muted)" />
            </div>
          ) : amnestyRequest?.status === 'approved' ? (
            /* Af Onaylandı Ekranı */
            <motion.div
              key="approved"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                background: 'rgba(34, 197, 94, 0.1)',
                border: '1px solid rgba(34, 197, 94, 0.3)',
                borderRadius: 16,
                padding: '20px 16px',
                marginBottom: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#22c55e', fontWeight: 800, fontSize: 15, marginBottom: 6 }}>
                <CheckCircle2 size={20} />
                Af Talebiniz Onaylandı!
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 16 }}>
                Yetkililer tarafından cezanız affedildi. Artık odaya bağlanabilirsiniz.
              </p>
              <button
                onClick={onRetry}
                className="btn btn-success"
                style={{ width: '100%', height: 42, fontWeight: 800, borderRadius: 12 }}
              >
                Odaya Katıl
              </button>
            </motion.div>
          ) : amnestyRequest?.status === 'pending' ? (
            /* Beklemede Ekranı */
            <motion.div
              key="pending"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                background: 'rgba(245, 158, 11, 0.08)',
                border: '1px solid rgba(245, 158, 11, 0.25)',
                borderRadius: 16,
                padding: '20px 16px',
                marginBottom: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--accent-primary)', fontWeight: 800, fontSize: 14, marginBottom: 8 }}>
                <Clock className="animate-pulse" size={18} />
                Af Talebi Değerlendiriliyor
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 12 }}>
                Af talebiniz kule komutanlarına iletildi. Bir yetkili onayladığında bu sayfa otomatik açılacaktır.
              </p>
              {amnestyRequest.reason && (
                <div style={{
                  fontSize: 11,
                  fontStyle: 'italic',
                  color: 'var(--text-muted)',
                  background: 'var(--bg-surface)',
                  padding: '8px 12px',
                  borderRadius: 8,
                  marginBottom: 14,
                  border: '1px solid var(--border-subtle)',
                }}>
                  &quot;{amnestyRequest.reason}&quot;
                </div>
              )}
              <button
                onClick={handleCancelAppeal}
                className="btn btn-ghost"
                style={{ fontSize: 12, color: 'var(--text-muted)', height: 32 }}
              >
                Talebi Geri Çek
              </button>
            </motion.div>
          ) : amnestyRequest?.status === 'rejected' ? (
            /* Reddedildi Ekranı */
            <motion.div
              key="rejected"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                borderRadius: 16,
                padding: '20px 16px',
                marginBottom: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#ef4444', fontWeight: 800, fontSize: 14, marginBottom: 6 }}>
                <XCircle size={18} />
                Af Talebiniz Reddedildi
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 16 }}>
                Kule yetkilileri af talebinizi şu an için onaylamadı.
              </p>
              <button
                onClick={handleCancelAppeal}
                className="btn btn-ghost"
                style={{ fontSize: 12, color: 'var(--accent-primary)', textDecoration: 'underline' }}
              >
                Tekrar Af İsteğinde Bulun
              </button>
            </motion.div>
          ) : (
            /* Af Talebi Gönderme Formu */
            <motion.form
              key="form"
              onSubmit={handleSubmitAppeal}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}
            >
              <div style={{ textAlign: 'left' }}>
                <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 6 }}>
                  Af Talebi Gerekçesi (Opsiyonel)
                </label>
                <textarea
                  value={appealReason}
                  onChange={(e) => setAppealReason(e.target.value)}
                  placeholder="Bir yanlış anlaşılma oldu, affımı rica ediyorum..."
                  rows={2}
                  maxLength={200}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-default)',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    fontFamily: 'Inter, sans-serif',
                    resize: 'none',
                    outline: 'none',
                  }}
                  className="input"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary"
                style={{
                  height: 44,
                  borderRadius: 12,
                  fontWeight: 800,
                  fontSize: 13,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <Send size={15} />
                {submitting ? 'İletiliyor...' : 'Ban Affı Talep Et'}
              </button>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Geri Dönüş Linkleri */}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          {towerId && (
            <Link
              href={`/tower/${towerId}`}
              className="btn btn-ghost"
              style={{ flex: 1, height: 38, fontSize: 12, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <ArrowLeft size={14} /> Kuleye Dön
            </Link>
          )}
          <Link
            href="/lobby"
            className="btn btn-ghost"
            style={{ flex: 1, height: 38, fontSize: 12, borderRadius: 10 }}
          >
            Lobiye Git
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
