'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { collection, addDoc, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Leaf, X, Save, MessageSquare, Sparkles, Lock, ShieldAlert } from 'lucide-react';
import { isPremiumUser } from '@/lib/roles';
import { useSession } from 'next-auth/react';
import { useEffect } from 'react';
import { toast } from 'sonner';

interface CreateGardenModalProps {
  onClose: () => void;
  userId: string;
  userName: string;
  towerId: string;
  editGarden?: { id: string; name: string; description?: string } | null;
}

export function CreateGardenModal({ onClose, userId, userName, towerId, editGarden }: CreateGardenModalProps) {
  const { data: session } = useSession();
  const [name, setName] = useState(editGarden?.name || '');
  const [description, setDescription] = useState(editGarden?.description || '');
  const [creating, setCreating] = useState(false);

  const isPremium = isPremiumUser(session?.user?.email, (session?.user as { isPremium?: boolean } | undefined)?.isPremium);

  const handleCreate = async () => {
    if (!name.trim()) return;
    if (!db) {
      toast.error('Firebase yapılandırması kullanılamıyor.');
      return;
    }
    const firestore = db;
    setCreating(true);

    try {
      if (editGarden) {
        // Düzenleme modu
        const gardenRef = doc(firestore, 'innerGardens', editGarden.id);
        await updateDoc(gardenRef, {
          name: name.trim(),
          description: description.trim(),
        });
      } else {
        // Yeni oluşturma modu
        await addDoc(collection(firestore, 'innerGardens'), {
          towerId,
          name: name.trim(),
          description: description.trim(),
          createdBy: userId,
          createdByName: userName,
          createdAt: serverTimestamp(),
        });
      }
      onClose();
    } catch (e) {
      console.error('Bahçe kaydetme hatası:', e);
      setCreating(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        backgroundColor: 'rgba(0,0,0,0.7)',


      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        style={{
          width: '100%',
          maxWidth: '440px',
          borderRadius: '24px',
          padding: '32px 28px',
          border: '1px solid var(--border-default)',
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.6)',

          transform: 'translateZ(0)',
        }}
      >
        {/* Dekoratif GPU Işığı */}
        <div style={{
          position: 'absolute',
          top: '-40px',
          right: '-40px',
          width: '200px',
          height: '200px',
          background: 'radial-gradient(circle, rgba(16, 185, 129, 0.2) 0%, transparent 70%)',
          pointerEvents: 'none',
        }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '40px' }}>
          <div style={{
            width: '64px',
            height: '64px',
            borderRadius: '16px',
            background: 'rgba(16, 185, 129, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid rgba(16, 185, 129, 0.2)',
          }}>
            <Leaf size={32} color="#10B981" />
          </div>
          <div>
            <h2 style={{ fontSize: '24px', fontWeight: 900, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.02em' }}>{editGarden ? 'Bahçeyi Düzenle' : 'İç Bahçe Kur'}</h2>
            <p style={{ margin: '4px 0 0', fontSize: '10px', color: '#10B981', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.15em' }}>{editGarden ? 'Bahçe ayarlarını güncelle' : 'Sohbetin filizleneceği yer.'}</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '10px', fontWeight: 900, marginBottom: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.15em' }}>
              Bahçe Adı
            </label>
            <div style={{ position: 'relative' }}>
               <input
                type="text"
                placeholder="Örn: Genel Sohbet..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{
                  width: '100%',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '16px',
                  padding: '16px 20px',
                  color: 'var(--text-primary)',
                  fontSize: '16px',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
                autoFocus
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '10px', fontWeight: 900, marginBottom: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.15em' }}>
              Kısa Bir Tanım
            </label>
            <textarea
              placeholder="Bu bahçede neler konuşulacak?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{
                width: '100%',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '16px',
                padding: '16px 20px',
                color: 'var(--text-primary)',
                fontSize: '14px',
                outline: 'none',
                resize: 'none',
                height: '110px',
                boxSizing: 'border-box'
              }}
              rows={3}
            />
          </div>

          <div style={{ padding: '16px', background: 'var(--bg-hover)', borderRadius: '16px', border: '1px solid var(--border-subtle)', display: 'flex', gap: '14px' }}>
            <Sparkles size={20} color="#10B981" style={{ flexShrink: 0, opacity: 0.7 }} />
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.6' }}>
              İç Bahçeler sadece yazılı sohbete odaklıdır. Sesli odaya bağlanmadan üyelerle iletişimde kalabilirsin.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', marginTop: '48px' }}>
          <button
            onClick={onClose}
            style={{
              flex: 1,
              height: '56px',
              borderRadius: '16px',
              backgroundColor: 'transparent',
              border: 'none',
              color: 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '14px',
              cursor: 'pointer'
            }}
          >
            Vazgeç
          </button>
          <button
            onClick={handleCreate}
            disabled={!name.trim() || creating}
            style={{
              flex: 2,
              height: '56px',
              borderRadius: '16px',
              backgroundColor: '#10B981',
              border: 'none',
              color: 'white',
              fontWeight: 900,
              fontSize: '14px',
              cursor: 'pointer',
              opacity: !name.trim() || creating ? 0.3 : 1,
              boxShadow: '0 8px 16px rgba(16, 185, 129, 0.15)'
            }}
          >
            {creating ? 'İşleniyor...' : editGarden ? 'KAYDET' : 'BAHÇEYİ KUR'}
          </button>
        </div>

        {!isPremium && !editGarden && (
          <div style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',

            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 40,
            textAlign: 'center',
            zIndex: 10
          }}>
            <div style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'rgba(245,158,11,0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 20,
              border: '1px solid rgba(245,158,11,0.2)'
            }}>
              <Lock size={32} color="var(--accent-primary)" />
            </div>
            <h3 style={{ fontSize: 20, fontWeight: 900, marginBottom: 12 }}>Premium Özellik</h3>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 32 }}>
              İç Bahçeler (Yazılı Kanallar) sadece Premium kulelere özeldir. <br/>Topluluğunu bir üst seviyeye taşımak için Premium&apos;a geç.
            </p>
            <button 
              onClick={onClose}
              className="btn btn-primary"
              style={{ padding: '0 32px', height: 48, borderRadius: 12 }}
            >
              Anladım
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
