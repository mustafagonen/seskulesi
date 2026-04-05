'use client';

import { useState } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { generateRoomId } from '@/lib/utils';
import { Plus, X, Radio } from 'lucide-react';

interface CreateRoomModalProps {
  onClose: () => void;
  userId: string;
  userName: string;
  towerId: string;
}

export function CreateRoomModal({ onClose, userId, userName, towerId }: CreateRoomModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [maxParticipants, setMaxParticipants] = useState(25);
  const [tags, setTags] = useState('');
  const [creating, setCreating] = useState(false);
  const router = require('next/navigation').useRouter();

  const handleCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);

    try {
      const roomId = generateRoomId();
      const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean);

      await addDoc(collection(db, 'rooms'), {
        id: roomId,
        towerId,
        name: name.trim(),
        description: description.trim(),
        createdBy: userId,
        createdByName: userName,
        createdAt: serverTimestamp(),
        maxParticipants,
        isPublic: true,
        isQuickRoom: false,
        activeParticipants: 0,
        tags: tagList,
      });

      router.push(`/room/${roomId}`);
      onClose();
    } catch (e) {
      console.error('Oda oluşturma hatası:', e);
      setCreating(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(0,0,0,0.6)',
        backdropFilter: 'blur(4px)',
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="animate-fade-in"
    >
      <div
        className="glass animate-fade-in-up"
        style={{
          width: '100%',
          maxWidth: 440,
          borderRadius: 20,
          padding: '32px 28px',
          border: '1px solid var(--border-default)',
          background: 'var(--bg-surface)',
        }}
        role="dialog"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <div style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            background: 'var(--accent-primary-muted)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid rgba(245,158,11,0.2)'
          }}>
            <Radio size={20} color="var(--accent-primary)" />
          </div>
          <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.25rem', fontWeight: 800 }}>Yeni Oda Oluştur</h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>
              Oda Adı *
            </label>
            <input
              type="text"
              placeholder="Sohbet Odası, Müzik Kanallı..."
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
              style={{ width: '100%', accentColor: 'var(--accent-primary)', height: 16 }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
          <button
            onClick={onClose}
            className="btn btn-ghost"
            style={{ flex: 1 }}
          >
            Vazgeç
          </button>
          <button
            onClick={handleCreate}
            className="btn btn-primary"
            style={{ flex: 2 }}
            disabled={!name.trim() || creating}
          >
            {creating ? 'Oluşturuluyor...' : 'Odayı Kur'}
          </button>
        </div>
      </div>
    </div>
  );
}
