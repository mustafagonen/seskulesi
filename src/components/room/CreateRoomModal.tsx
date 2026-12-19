'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { collection, addDoc, doc, setDoc, updateDoc, serverTimestamp, getDocs, query, where, increment } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { generateRoomId } from '@/lib/utils';
import { pickCsMap } from '@/lib/cs-maps';
import { Globe, Lock, Info, ShieldAlert, Headphones } from 'lucide-react';
import { isPremiumUser } from '@/lib/roles';
import { useSession } from 'next-auth/react';
import { useLoading } from '@/providers/LoadingProvider';
import { toast } from 'sonner';
import type { Room } from '@/types';

interface CreateRoomModalProps {
  onClose: () => void;
  userId: string;
  userName: string;
  towerId: string;
  isTowerPublic: boolean; // Kule genele açıksa, oda gizlilik seçimi aktif
  editRoom?: Room | null; // Düzenleme modu için
}

export function CreateRoomModal({ onClose, userId, userName, towerId, isTowerPublic, editRoom }: CreateRoomModalProps) {
  const { data: session } = useSession();
  const { showLoading, hideLoading } = useLoading();
  const router = useRouter();
  const [name, setName] = useState(editRoom?.name || '');
  const [description, setDescription] = useState(editRoom?.description || '');
  const [maxParticipants, setMaxParticipants] = useState(editRoom?.maxParticipants || 25);
  const [tags, setTags] = useState(editRoom?.tags?.join(', ') || '');
  // Kule özel ise oda da zorunlu olarak özel
  const [isRoomPublic, setIsRoomPublic] = useState(editRoom ? editRoom.isPublic : isTowerPublic);
  const [creating, setCreating] = useState(false);
  const [roomCount, setRoomCount] = useState(0);
  const [usedMaps, setUsedMaps] = useState<string[]>([]);
  const [checkingLimit, setCheckingLimit] = useState(true);

  const isPremium = useMemo(() => isPremiumUser(session?.user?.email, (session?.user as { isPremium?: boolean } | undefined)?.isPremium), [session?.user?.email]);

  // Check current room count in this tower
  useEffect(() => {
    async function checkLimit() {
      if (!db || !towerId) return;
      const firestore = db;
      try {
        const q = query(collection(firestore, 'rooms'), where('towerId', '==', towerId));
        const snap = await getDocs(q);
        setRoomCount(snap.size);
        setUsedMaps(snap.docs.map((d) => String(d.data().mapTheme || '')).filter(Boolean));
      } catch (err) {
        console.error('Room limit check error:', err);
      } finally {
        setCheckingLimit(false);
      }
    }
    checkLimit();
  }, [towerId]);

  const handleCreate = async () => {
    if (!name.trim()) return;
    if (!db) {
      toast.error('Firebase yapılandırması kullanılamıyor.');
      return;
    }
    const firestore = db;
    const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as { isGuest?: boolean } | undefined)?.isGuest;
    if (isGuest) {
      toast.error('Oda oluşturmak için lütfen Google hesabınızla giriş yapın.');
      onClose();
      return;
    }
    if (!isPremium && !editRoom && roomCount >= 3) return; // Prevent new room if limit reached
    setCreating(true);
    if (!editRoom) showLoading('Oda Hazırlanıyor...');

    try {
      const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean);
      // Kule özel ise oda her zaman özel
      const finalIsPublic = !isTowerPublic ? false : isRoomPublic;

      if (editRoom) {
        // Düzenleme modu - Dokümanı hem ID sorgusuyla hem de doğrudan referansla kontrol et
        const qRoom = query(collection(firestore, 'rooms'), where('id', '==', editRoom.id));
        const roomSnap = await getDocs(qRoom);
        
        if (!roomSnap.empty) {
          await updateDoc(roomSnap.docs[0].ref, {
            name: name.trim(),
            description: description.trim(),
            maxParticipants,
            isPublic: finalIsPublic,
            tags: tagList,
          });
        } else {
          // Doğrudan doc ID ile güncelle
          await setDoc(doc(firestore, 'rooms', editRoom.id), {
            id: editRoom.id,
            towerId,
            name: name.trim(),
            description: description.trim(),
            maxParticipants,
            isPublic: finalIsPublic,
            tags: tagList,
          }, { merge: true });
        }

        toast.success('Oda başarıyla güncellendi.');
        setCreating(false);
        onClose();
        return;
      } else {
        // Yeni oda açma modu
        const roomId = generateRoomId();

        await setDoc(doc(firestore, 'rooms', roomId), {
          id: roomId,
          towerId,
          name: name.trim(),
          description: description.trim(),
          createdBy: userId,
          createdByName: userName,
          createdAt: serverTimestamp(),
          maxParticipants,
          isPublic: finalIsPublic,
          isQuickRoom: false,
          mapTheme: pickCsMap(usedMaps),
          activeParticipants: 0,
          tags: tagList,
        });

        // Update tower room count (Find doc by 'id' field)
        const qTower = query(collection(firestore, 'towers'), where('id', '==', towerId));
        const towerSnap = await getDocs(qTower);
        
        if (!towerSnap.empty) {
          await updateDoc(towerSnap.docs[0].ref, {
            roomCount: increment(1)
          });
        }

        toast.success('Oda başarıyla oluşturuldu.');
        setCreating(false);
        hideLoading();
        router.push(`/room/${roomId}`);
        onClose();
      }
    } catch (e: unknown) {
      console.error('Oda kaydetme hatası:', e);
      toast.error(e instanceof Error ? e.message : 'Oda kaydedilemedi. Lütfen tekrar deneyin.');
      setCreating(false);
      hideLoading();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(0,0,0,0.65)',


      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        style={{
          width: '100%',
          maxWidth: 460,
          borderRadius: 24,
          padding: '32px 28px',
          border: '1px solid var(--border-default)',
          background: 'var(--bg-surface)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.6)',
          position: 'relative',
          overflow: 'hidden',

          transform: 'translateZ(0)',
        }}
        role="dialog"
      >
        {/* Dekoratif arka plan ışığı (GPU hızlandırmalı) */}
        <div style={{
          position: 'absolute', top: -40, right: -40,
          width: 160, height: 160,
          background: 'radial-gradient(circle, var(--accent-primary-muted) 0%, transparent 70%)',
          pointerEvents: 'none'
        }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 10,
            background: 'var(--accent-primary-muted)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '1px solid rgba(245,158,11,0.2)'
          }}>
            <Headphones size={20} color="var(--accent-primary)" />
          </div>
          <div>
            <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.25rem', fontWeight: 800 }}>{editRoom ? 'Odayı Düzenle' : 'Yeni Oda Oluştur'}</h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{editRoom ? 'Odanın ayarlarını güncelle.' : 'Bu kule içinde yeni bir sesli alan aç.'}</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>
              Oda Adı *
            </label>
            <input
              type="text"
              placeholder="Sohbet Odası, Müzik Kanalı..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input"
              maxLength={50}
              autoFocus
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>
              Açıklama
            </label>
            <input
              type="text"
              placeholder="Bu odada ne konuşulacak?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input"
              maxLength={100}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>
              Etiketler (virgülle ayır)
            </label>
            <input
              type="text"
              placeholder="sohbet, oyun, müzik"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              className="input"
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>
              Katılımcı Sınırı: <span style={{ color: 'var(--accent-primary)' }}>{maxParticipants}</span>
            </label>
            <input
              type="range"
              min={2}
              max={50}
              value={maxParticipants}
              onChange={(e) => setMaxParticipants(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--accent-primary)', height: 16, outline: 'none', cursor: 'pointer' }}
            />
          </div>

          {/* Oda Gizlilik Seçimi */}
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, marginBottom: 10, color: 'var(--text-secondary)' }}>
              Oda Erişimi
              {!isTowerPublic && (
                <span style={{
                  fontSize: 11, background: 'rgba(239,68,68,0.1)', color: '#EF4444',
                  border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, padding: '2px 8px', fontWeight: 700
                }}>
                  Özel Kule — Kilitli
                </span>
              )}
            </label>

            {!isTowerPublic ? (
              /* Kule özel ise oda da zorunlu özel — bilgi göster */
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.2)',
                borderRadius: 12, padding: '12px 14px',
              }}>
                <Lock size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <p style={{ fontSize: 13, fontWeight: 700, color: '#EF4444', marginBottom: 2 }}>Bu oda otomatik olarak özeldir.</p>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    Kule özel (gizli) olduğu için tüm odaları yalnızca kule üyeleri görebilir ve girebilir.
                  </p>
                </div>
              </div>
            ) : (
              /* Kule genel ise oda tercihi yapılabilir */
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setIsRoomPublic(true)}
                  style={{
                    background: isRoomPublic ? 'var(--accent-primary-muted)' : 'var(--bg-elevated)',
                    border: `1.5px solid ${isRoomPublic ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                    borderRadius: 12, padding: '12px 10px',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
                    cursor: 'pointer', transition: 'all 0.2s',
                  }}
                >
                  <Globe size={18} color={isRoomPublic ? 'var(--accent-primary)' : 'var(--text-muted)'} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: isRoomPublic ? 'var(--text-primary)' : 'var(--text-muted)' }}>Herkese Açık</span>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', textAlign: 'center' }}>Ziyaretçiler de girebilir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsRoomPublic(false)}
                  style={{
                    background: !isRoomPublic ? 'rgba(239,68,68,0.08)' : 'var(--bg-elevated)',
                    border: `1.5px solid ${!isRoomPublic ? '#EF4444' : 'var(--border-subtle)'}`,
                    borderRadius: 12, padding: '12px 10px',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
                    cursor: 'pointer', transition: 'all 0.2s',
                  }}
                >
                  <Lock size={18} color={!isRoomPublic ? '#EF4444' : 'var(--text-muted)'} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: !isRoomPublic ? 'var(--text-primary)' : 'var(--text-muted)' }}>Sadece Üyeler</span>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', textAlign: 'center' }}>Kule üyeleri girebilir</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
          <button
            onClick={onClose}
            className="btn btn-ghost"
            style={{ flex: 1, borderRadius: 12 }}
          >
            Vazgeç
          </button>
          <button
            onClick={handleCreate}
            className="btn btn-primary"
            style={{ flex: 2, borderRadius: 12, fontWeight: 700 }}
            disabled={!name.trim() || creating || (roomCount >= 3 && !isPremium && !editRoom) || checkingLimit}
          >
            {checkingLimit ? 'Kontrol...' : creating ? 'Kaydediliyor...' : (roomCount >= 3 && !isPremium && !editRoom) ? 'Limit Doldu' : editRoom ? 'KAYDET' : 'Odayı Kur'}
          </button>
        </div>

        {roomCount >= 3 && !isPremium && !editRoom && (
          <div style={{
            marginTop: 20,
            padding: '12px 16px',
            background: 'rgba(239, 68, 68, 0.05)',
            border: '1px solid rgba(239, 68, 68, 0.1)',
            borderRadius: 12,
            display: 'flex',
            gap: 12,
            alignItems: 'flex-start'
          }}>
            <ShieldAlert size={18} color="#EF4444" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, color: '#EF4444', margin: '0 0 4px' }}>Oda Limiti Aşıldı</p>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5, margin: 0 }}>
                Standart kuleler en fazla 3 ses odasına sahip olabilir. Yeni bir oda açmak için mevcut odaları silmeniz veya kulenizi Premium&apos;a yükseltmeniz gerekir.
              </p>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
