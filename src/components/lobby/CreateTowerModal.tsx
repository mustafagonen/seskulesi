'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { collection, addDoc, serverTimestamp, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { generateRoomId } from '@/lib/utils';
import { Castle, X, Save, ShieldAlert } from 'lucide-react';
import { isPremiumUser } from '@/lib/roles';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

interface CreateTowerModalProps {
  onClose: () => void;
  userId: string;
  userName: string;
}

export function CreateTowerModal({ onClose, userId, userName }: CreateTowerModalProps) {
  const { data: session } = useSession();
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [bannerColor, setBannerColor] = useState('#f91515');
  const [isPublic, setIsPublic] = useState(true);
  const [creating, setCreating] = useState(false);
  const [towerCount, setTowerCount] = useState(0);
  const [checkingLimit, setCheckingLimit] = useState(true);
  
  const router = useRouter();

  const userFlags = session?.user as { isPremium?: boolean; isGuest?: boolean } | undefined;
  const isPremium = isPremiumUser(session?.user?.email, userFlags?.isPremium);

  // Check current tower count
  useEffect(() => {
    async function checkLimit() {
      if (!db || !userId) {
        setCheckingLimit(false);
        return;
      }
      try {
        const q = query(collection(db, 'towers'), where('ownerId', '==', userId));
        const snap = await getDocs(q);
        setTowerCount(snap.size);
      } catch (err) {
        console.error('Limit check error:', err);
      } finally {
        setCheckingLimit(false);
      }
    }
    checkLimit();
  }, [userId]);

  const colors = [
    { name: 'Kırmızı', value: '#f91515' },
    { name: 'Amber', value: '#F59E0B' },
    { name: 'Zümrüt', value: '#10B981' },
    { name: 'Safir', value: '#3B82F6' },
    { name: 'Mor', value: '#8B5CF6' },
    { name: 'Gül', value: '#EC4899' },
    { name: 'Gün Batımı', value: '#F97316' },
    { name: 'Turkuaz', value: '#06B6D4' },
    { name: 'Erik', value: '#D946EF' },
  ];

  const handleCreate = async () => {
    if (!name.trim()) return;
    const isGuest = session?.user?.id?.startsWith('guest_') || userFlags?.isGuest;
    if (isGuest) {
      toast.error('Kule oluşturmak için lütfen Google hesabınızla giriş yapın.');
      onClose();
      return;
    }
    if (!isPremium && towerCount >= 1) return;
    if (!db) {
      toast.error('Firebase yapılandırması kullanılamıyor.');
      return;
    }
    setCreating(true);

    try {
      const towerId = 'tower-' + generateRoomId();
      const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean);
      
      const { doc: fDoc, setDoc, serverTimestamp: fTimestamp } = await import('firebase/firestore');

      // Generate unique tower ID: NAME#1234
      const randomDigits = Math.floor(1000 + Math.random() * 9000).toString();
      const uniqueId = `${(shortName || name.substring(0, 3)).toUpperCase().trim()}#${randomDigits}`;

      // Kuleyi oluştur (Document ID = towerId)
      await setDoc(fDoc(db, 'towers', towerId), {
        id: towerId,
        uniqueId,
        name: name.trim(),
        shortName: (shortName || name.substring(0, 3)).toUpperCase().trim(),
        description: description.trim(),
        ownerId: userId,
        ownerName: userName,
        createdAt: fTimestamp(),
        roomCount: 0,
        isPublic,
        tags: tagList,
        bannerColor,
      });

      const memberId = `${towerId}_${userId}`;
      
      await setDoc(fDoc(db, 'towerMembers', memberId), {
        id: memberId,
        towerId,
        userId,
        joinedAt: fTimestamp(),
        role: 'founder',
        originalRole: 'founder',
        email: session?.user?.email || '',
        displayName: userName || 'Kullanıcı',
        photoURL: '', 
      });

      // Redirect to the new tower page
      router.push(`/tower/${towerId}`);
      onClose();
    } catch (e) {
      console.error('Kule inşa etme hatası:', e);
      setCreating(false);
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
          maxWidth: 480,
          borderRadius: 24,
          padding: '32px 28px',
          border: '1px solid var(--border-default)',
          position: 'relative',
          overflow: 'hidden',
          background: 'var(--bg-surface)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.6)',

          transform: 'translateZ(0)',
        }}
        role="dialog"
      >
        {/* Dekoratif arka plan GPU ışığı */}
        <div style={{
          position: 'absolute',
          top: -40,
          right: -40,
          width: 200,
          height: 200,
          background: 'radial-gradient(circle, var(--accent-primary-muted) 0%, transparent 70%)',
          pointerEvents: 'none'
        }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: 'var(--accent-primary-muted)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid rgba(245,158,11,0.2)'
          }}>
            <Castle size={24} color="var(--accent-primary)" />
          </div>
          <div>
            <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800 }}>Kule İnşa Et</h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Yeni bir topluluğun temelini at.</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{ flex: 2 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
                Kule Adı *
              </label>
              <input
                type="text"
                placeholder="Örn: Oyun Kulesi, Müzik Kulesi..."
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!shortName) {
                    setShortName(e.target.value.substring(0, 3).toUpperCase());
                  }
                }}
                className="input"
                maxLength={50}
                autoFocus
                style={{ fontSize: 15, padding: '12px 16px' }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
                Kısa İsim *
              </label>
              <input
                type="text"
                placeholder="Örn: XYZ"
                value={shortName}
                onChange={(e) => setShortName(e.target.value.toUpperCase())}
                className="input"
                maxLength={3}
                style={{ fontSize: 15, padding: '12px 16px', textAlign: 'center' }}
              />
            </div>
          </div>

          <div style={{
            background: 'rgba(255,255,255,0.03)',
            borderRadius: 16,
            padding: '16px 20px',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: 20
          }}>
            <div style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--accent-primary)' }}>Önizleme</span>
              <div style={{ 
                width: 48, 
                height: 48, 
                borderRadius: 16, 
                background: bannerColor, 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                color: '#fff',
                fontSize: 16,
                fontWeight: 800,
                boxShadow: `0 8px 16px ${bannerColor}33`,
                animation: 'pulse 2s infinite'
              }}>
                {shortName || (name ? name.substring(0, 1).toUpperCase() : '?')}
              </div>
            </div>
            <div style={{ flex: 3 }}>
              <span style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--text-muted)' }}>Renk Tonu</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {colors.map(c => (
                  <button
                    key={c.value}
                    onClick={() => setBannerColor(c.value)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: c.value,
                      border: bannerColor === c.value ? '2px solid #fff' : 'none',
                      cursor: 'pointer',
                      padding: 0,
                      transition: 'transform 0.2s',
                      transform: bannerColor === c.value ? 'scale(1.2)' : 'scale(1)'
                    }}
                    title={c.name}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
              Açıklama
            </label>
            <textarea
              placeholder="Bu kulede neler olacak? Kısa bir özet geç..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input"
              rows={3}
              maxLength={200}
              style={{ fontSize: 14, padding: '12px 16px', resize: 'none', height: 80 }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
              Etiketler (virgülle ayır)
            </label>
            <input
              type="text"
              placeholder="gaming, sohbet, tech"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              className="input"
              style={{ fontSize: 14, padding: '12px 16px' }}
            />
          </div>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            background: 'rgba(255,255,255,0.03)',
            borderRadius: 16,
            border: '1px solid var(--border-subtle)'
          }}>
            <div>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>Lobi Paylaşımı</span>
              <span style={{ display: 'block', fontSize: 11, color: isPublic ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {isPublic ? 'Kuleniz herkes tarafından keşfedilebilir.' : 'Kuleniz sadece UID veya link ile bulunabilir.'}
              </span>
            </div>
            <button
              onClick={() => setIsPublic(!isPublic)}
              style={{
                width: 48,
                height: 24,
                borderRadius: 12,
                background: isPublic ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                border: 'none',
                position: 'relative',
                transition: 'all 0.3s'
              }}
            >
              <div style={{
                position: 'absolute',
                top: 4,
                left: isPublic ? 28 : 4,
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#fff',
                transition: 'all 0.3s'
              }} />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, marginTop: 32 }}>
          <button
            onClick={onClose}
            className="btn btn-ghost"
            style={{ flex: 1, height: 48, borderRadius: 12 }}
          >
            Vazgeç
          </button>
          <button
            onClick={handleCreate}
            className="btn btn-primary"
            style={{ flex: 2, height: 48, borderRadius: 12, fontWeight: 700 }}
            disabled={!name.trim() || creating || (towerCount >= 1 && !isPremium) || checkingLimit}
          >
            {checkingLimit ? 'Kontrol Ediliyor...' : creating ? 'Temeller Atılıyor...' : (towerCount >= 1 && !isPremium) ? 'Limit Doldu' : (
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                <Save size={18} /> Kuleyi Kur
              </span>
            )}
          </button>
        </div>

        {towerCount >= 1 && !isPremium && (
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
              <p style={{ fontSize: 13, fontWeight: 700, color: '#EF4444', margin: '0 0 4px' }}>Kule Limiti Aşıldı</p>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5, margin: 0 }}>
                Standart hesaplar en fazla 1 kule sahibi olabilir. Yeni bir kule kurmak için mevcut kulenizi silmeniz veya Premium&apos;a geçmeniz gerekir.
              </p>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
