'use client';

import { useState, useEffect } from 'react';
import {
  collection, query, where, onSnapshot, deleteDoc,
  getDocs, writeBatch, doc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Tower } from '@/types';
import { X, Trash2, LogOut, Users, Crown, Shield, User, AlertTriangle, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

interface TowerManageModalProps {
  tower: Tower;
  userId: string;
  isOwner: boolean;
  onClose: () => void;
  onLeave: () => void;   // Caller handles leaving
  onDelete: () => void;  // Caller handles deletion
}

interface Member {
  docId: string;
  userId: string;
  joinedAt: any;
  displayName?: string;
  photoURL?: string;
}

export function TowerManageModal({
  tower, userId, isOwner, onClose, onLeave, onDelete
}: TowerManageModalProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [confirmAction, setConfirmAction] = useState<'leave' | 'delete' | null>(null);
  const [processing, setProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<'members' | 'danger'>('members');

  // Üye listesini getir
  useEffect(() => {
    const q = query(
      collection(db, 'towerMembers'),
      where('towerId', '==', tower.id)
    );

    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({
        docId: d.id,
        ...d.data()
      })) as Member[];
      setMembers(data);
      setLoadingMembers(false);
    });

    return () => unsub();
  }, [tower.id]);

  const handleLeave = async () => {
    setProcessing(true);
    try {
      // towerMembers'dan kullanıcıyı sil
      const q = query(
        collection(db, 'towerMembers'),
        where('towerId', '==', tower.id),
        where('userId', '==', userId)
      );
      const snap = await getDocs(q);
      const batch = writeBatch(db);
      snap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
      onLeave();
      onClose();
    } catch (e) {
      console.error('Kuleden çıkma hatası:', e);
      setProcessing(false);
    }
  };

  const handleDelete = async () => {
    setProcessing(true);
    try {
      const batch = writeBatch(db);

      // 1. Tüm towerMembers belgelerini sil
      const membersSnap = await getDocs(
        query(collection(db, 'towerMembers'), where('towerId', '==', tower.id))
      );
      membersSnap.docs.forEach(d => batch.delete(d.ref));

      // 2. Tüm odaları sil
      const roomsSnap = await getDocs(
        query(collection(db, 'rooms'), where('towerId', '==', tower.id))
      );
      roomsSnap.docs.forEach(d => batch.delete(d.ref));

      // 3. Kuleyi sil (docId'yi bul: id alanına göre)
      const towerSnap = await getDocs(
        query(collection(db, 'towers'), where('id', '==', tower.id))
      );
      towerSnap.docs.forEach(d => batch.delete(d.ref));

      await batch.commit();
      onDelete();
      onClose();
    } catch (e) {
      console.error('Kule silme hatası:', e);
      setProcessing(false);
    }
  };

  const tabs = [
    { id: 'members' as const, label: 'Üyeler', icon: Users },
    { id: 'danger' as const, label: 'Yönetim', icon: Shield },
  ];

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24, background: 'rgba(0,0,0,0.75)',
        backdropFilter: 'blur(8px)',
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="animate-fade-in"
    >
      <div
        className="animate-fade-in-up"
        style={{
          width: '100%', maxWidth: 500,
          background: 'var(--bg-surface)',
          borderRadius: 24,
          border: '1px solid var(--border-default)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
          overflow: 'hidden',
          position: 'relative',
        }}
        role="dialog"
      >
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex', alignItems: 'center', gap: 12,
          background: `linear-gradient(to right, ${tower.bannerColor || 'var(--accent-primary)'}22, transparent)`,
        }}>
          {/* Kule logosu */}
          <div style={{
            width: 44, height: 44, borderRadius: 14,
            background: tower.bannerColor || 'var(--accent-primary)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontSize: 16, fontWeight: 900,
            fontFamily: 'Outfit, sans-serif', flexShrink: 0,
          }}>
            {tower.shortName || tower.name.substring(0, 1).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.1rem', fontWeight: 800, marginBottom: 2 }}>
              {tower.name}
            </h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {members.length} üye · {tower.uniqueId}
            </p>
          </div>
          <button onClick={onClose} className="btn btn-icon btn-ghost">
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div style={{
          display: 'flex', borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-elevated)',
        }}>
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              style={{
                flex: 1, padding: '12px 16px',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                fontSize: 13, fontWeight: activeTab === t.id ? 700 : 500,
                color: activeTab === t.id ? 'var(--accent-primary)' : 'var(--text-muted)',
                background: 'none', border: 'none', cursor: 'pointer',
                borderBottom: activeTab === t.id ? '2px solid var(--accent-primary)' : '2px solid transparent',
                transition: 'all 0.2s',
              }}
            >
              <t.icon size={15} /> {t.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div style={{ maxHeight: 400, overflowY: 'auto', padding: '16px 24px' }}>

          {/* ÜYELER TAB */}
          {activeTab === 'members' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {loadingMembers ? (
                [1,2,3].map(i => (
                  <div key={i} className="skeleton" style={{ height: 52, borderRadius: 12 }} />
                ))
              ) : members.length === 0 ? (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 14, padding: '24px 0' }}>
                  Henüz üye yok.
                </p>
              ) : (
                members.map(member => {
                  const isThisOwner = member.userId === tower.ownerId;
                  const isThisMe = member.userId === userId;
                  return (
                    <div
                      key={member.docId}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12,
                        padding: '10px 12px', borderRadius: 12,
                        background: isThisMe ? 'var(--accent-primary-muted)' : 'var(--bg-elevated)',
                        border: `1px solid ${isThisMe ? 'rgba(245,158,11,0.2)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      {/* Avatar */}
                      <div style={{
                        width: 36, height: 36, borderRadius: '50%',
                        background: isThisOwner ? tower.bannerColor || 'var(--accent-primary)' : 'var(--bg-hover)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0, fontSize: 14, fontWeight: 800,
                        color: isThisOwner ? '#fff' : 'var(--text-secondary)',
                        fontFamily: 'Outfit, sans-serif',
                      }}>
                        {member.userId.substring(0, 1).toUpperCase()}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                            {isThisMe ? 'Sen' : member.userId}
                          </span>
                          {isThisOwner && (
                            <span style={{
                              fontSize: 10, fontWeight: 700,
                              background: (tower.bannerColor || '#f59e0b') + '20',
                              color: tower.bannerColor || 'var(--accent-primary)',
                              border: `1px solid ${(tower.bannerColor || '#f59e0b')}40`,
                              padding: '1px 6px', borderRadius: 6,
                              display: 'flex', alignItems: 'center', gap: 3,
                            }}>
                              <Crown size={9} /> Komutan
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {isThisOwner ? 'Kule sahibi' : 'Üye'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* YÖNETİM TAB */}
          {activeTab === 'danger' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

              {/* Kuleden Çık (Sahip değilse) */}
              {!isOwner && (
                <div style={{
                  borderRadius: 16, border: '1px solid rgba(239,68,68,0.2)',
                  overflow: 'hidden',
                }}>
                  <div style={{ padding: '16px 20px', background: 'rgba(239,68,68,0.05)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <LogOut size={18} color="#EF4444" />
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                        Kuleden Ayrıl
                      </span>
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 12 }}>
                      Bu kule ile olan üyeliğini sonlandıracaksın. Yeniden katılmak için keşfet sayfasını kullanabilirsin.
                    </p>

                    {confirmAction === 'leave' ? (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          onClick={() => setConfirmAction(null)}
                          className="btn btn-ghost btn-sm"
                          style={{ flex: 1 }}
                          disabled={processing}
                        >
                          İptal
                        </button>
                        <button
                          onClick={handleLeave}
                          disabled={processing}
                          style={{
                            flex: 2, padding: '8px 16px', borderRadius: 10,
                            background: '#EF4444', border: 'none',
                            color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                          }}
                        >
                          {processing ? 'Ayrılıyor...' : 'Evet, Ayrıl'}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmAction('leave')}
                        className="btn btn-sm"
                        style={{
                          background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
                          color: '#EF4444', borderRadius: 10, padding: '8px 16px',
                          fontSize: 13, fontWeight: 700, cursor: 'pointer',
                        }}
                      >
                        <LogOut size={14} /> Kuleden Ayrıl
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Kuleyi Sil (Sadece sahip) */}
              {isOwner && (
                <div style={{
                  borderRadius: 16, border: '1px solid rgba(239,68,68,0.3)',
                  overflow: 'hidden',
                }}>
                  <div style={{ padding: '16px 20px', background: 'rgba(239,68,68,0.06)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <Trash2 size={18} color="#EF4444" />
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                        Kuleyi Yık
                      </span>
                    </div>

                    {/* Tehlike uyarısı */}
                    <div style={{
                      display: 'flex', alignItems: 'flex-start', gap: 8,
                      background: 'rgba(239,68,68,0.1)', borderRadius: 10,
                      padding: '10px 12px', marginBottom: 12,
                      border: '1px solid rgba(239,68,68,0.15)',
                    }}>
                      <AlertTriangle size={14} color="#EF4444" style={{ flexShrink: 0, marginTop: 2 }} />
                      <p style={{ fontSize: 12, color: '#EF4444', lineHeight: 1.5 }}>
                        Bu işlem <strong>geri alınamaz.</strong> Kule, tüm odaları ve üyelikleri kalıcı olarak
                        silinecektir.
                      </p>
                    </div>

                    {confirmAction === 'delete' ? (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          onClick={() => setConfirmAction(null)}
                          className="btn btn-ghost btn-sm"
                          style={{ flex: 1 }}
                          disabled={processing}
                        >
                          İptal
                        </button>
                        <button
                          onClick={handleDelete}
                          disabled={processing}
                          style={{
                            flex: 2, padding: '8px 16px', borderRadius: 10,
                            background: '#EF4444', border: 'none',
                            color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                          }}
                        >
                          {processing ? 'Yıkılıyor...' : '⚠️ Evet, Yık'}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmAction('delete')}
                        style={{
                          background: '#EF4444', border: 'none',
                          color: '#fff', borderRadius: 10, padding: '8px 16px',
                          fontSize: 13, fontWeight: 700, cursor: 'pointer',
                          display: 'flex', alignItems: 'center', gap: 6,
                        }}
                      >
                        <Trash2 size={14} /> Kuleyi Kalıcı Sil
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Sahiplik bilgisi */}
              <div style={{
                padding: '12px 16px', borderRadius: 12,
                background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
                fontSize: 12, color: 'var(--text-muted)',
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <Crown size={13} color="var(--accent-primary)" />
                <span>
                  Kule Komutanı: <strong style={{ color: 'var(--text-primary)' }}>{tower.ownerName}</strong>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
