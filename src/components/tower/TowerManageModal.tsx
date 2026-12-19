'use client';

import { useState, useEffect } from 'react';
import {
  collection, query, where, onSnapshot, deleteDoc,
  getDocs, writeBatch, doc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Tower, TowerRole, TowerMember, AmnestyRequest } from '@/types';
import { 
  X, Trash2, LogOut, Users, Crown, Shield, User, 
  AlertTriangle, ChevronRight, Settings, Radio, 
  MicOff, Ban, Clock, CheckCircle, ChevronLeft, MoreHorizontal, Info, ShieldAlert, Check
} from 'lucide-react';
import { useRouter } from 'next/navigation';

function requireDb() {
  if (!db) throw new Error('Firebase yapılandırması kullanılamıyor.');
  return db;
}
import Image from 'next/image';
import { useSession } from 'next-auth/react';
import { isSuper, canManage, hasPermission, getRoleLabel, getRoleColor } from '@/lib/roles';
import { serverTimestamp, updateDoc } from 'firebase/firestore';

interface TowerManageModalProps {
  tower: Tower;
  userId: string;
  isOwner: boolean;
  onClose: () => void;
  onLeave: () => void;   // Caller handles leaving
  onDelete: () => void;  // Caller handles deletion
  defaultTab?: 'members' | 'manage_members' | 'danger';
}

export function TowerManageModal({
  tower, userId, isOwner, onClose, onLeave, onDelete, defaultTab
}: TowerManageModalProps) {
  const [members, setMembers] = useState<TowerMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [confirmAction, setConfirmAction] = useState<'leave' | 'delete' | null>(null);
  const [processing, setProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<'members' | 'manage_members' | 'danger'>(defaultTab ?? 'members');
  const [selectedMember, setSelectedMember] = useState<TowerMember | null>(null);
  const [confirmPunish, setConfirmPunish] = useState<{ role: TowerRole; durationHours: number | null; label: string } | null>(null);
  const [currentUserMember, setCurrentUserMember] = useState<TowerMember | null>(null);
  const [amnestyRequests, setAmnestyRequests] = useState<AmnestyRequest[]>([]);
  const { data: session } = useSession();
  const userEmail = session?.user?.email;

  // Üye listesini getir
  useEffect(() => {
    if (!db) return;
    const firestore = requireDb();
    const q = query(
      collection(firestore, 'towerMembers'),
      where('towerId', '==', tower.id)
    );

    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      })) as TowerMember[];
      setMembers(data);
      
      const me = data.find(m => m.userId === userId);
      setCurrentUserMember(me || null);
      
      setLoadingMembers(false);
    });

    return () => unsub();
  }, [tower.id]);

  // Af taleplerini dinle
  useEffect(() => {
    if (!db || !tower.id) return;
    const firestore = requireDb();
    const q = query(
      collection(firestore, 'amnestyRequests'),
      where('towerId', '==', tower.id),
      where('status', '==', 'pending')
    );

    const unsub = onSnapshot(q, (snap) => {
      setAmnestyRequests(snap.docs.map(d => ({ ...d.data(), id: d.id } as AmnestyRequest)));
    });

    return () => unsub();
  }, [tower.id]);

  // Modal içinden af talebini onayla
  const handleApproveAmnesty = async (req: AmnestyRequest) => {
    if (!db) return;
    const firestore = requireDb();
    try {
      const memberId = `${req.towerId}_${req.userId}`;
      const memberRef = doc(firestore, 'towerMembers', memberId);
      await updateDoc(memberRef, { role: 'cadet', punishmentEnd: null });
      
      try {
        const kicksQuery = query(
          collection(firestore, 'roomKicks'),
          where('towerId', '==', req.towerId),
          where('userId', '==', req.userId)
        );
        const kicksSnap = await getDocs(kicksQuery);
        kicksSnap.docs.forEach(d => deleteDoc(d.ref).catch(() => {}));
      } catch (kickErr) {
        console.warn('Room kick cleanup error in modal:', kickErr);
      }

      await updateDoc(doc(firestore, 'amnestyRequests', req.id), {
        status: 'approved',
        reviewedBy: userId,
        reviewedByName: session?.user?.nickname || session?.user?.name || 'Yetkili',
        reviewedAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('Af onaylama hatası:', e);
    }
  };

  // Modal içinden af talebini reddet
  const handleRejectAmnesty = async (req: AmnestyRequest) => {
    if (!db) return;
    const firestore = requireDb();
    try {
      await updateDoc(doc(firestore, 'amnestyRequests', req.id), {
        status: 'rejected',
        reviewedBy: userId,
        reviewedByName: session?.user?.nickname || session?.user?.name || 'Yetkili',
        reviewedAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('Af reddetme hatası:', e);
    }
  };

  const handleLeave = async () => {
    if (!db) return;
    const firestore = requireDb();
    setProcessing(true);
    try {
      // towerMembers'dan kullanıcıyı sil
      const q = query(
        collection(firestore, 'towerMembers'),
        where('towerId', '==', tower.id),
        where('userId', '==', userId)
      );
      const snap = await getDocs(q);
      const batch = writeBatch(firestore);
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
    if (!db) return;
    const firestore = requireDb();
    setProcessing(true);
    try {
      const batch = writeBatch(firestore);

      // 1. Tüm towerMembers belgelerini sil
      const membersSnap = await getDocs(
        query(collection(firestore, 'towerMembers'), where('towerId', '==', tower.id))
      );
      membersSnap.docs.forEach(d => batch.delete(d.ref));

      // 2. Tüm odaları sil
      const roomsSnap = await getDocs(
        query(collection(firestore, 'rooms'), where('towerId', '==', tower.id))
      );
      roomsSnap.docs.forEach(d => batch.delete(d.ref));

      // 3. Kuleyi sil (docId'yi bul: id alanına göre)
      const towerSnap = await getDocs(
        query(collection(firestore, 'towers'), where('id', '==', tower.id))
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

  const canModerate = isSuper(userEmail) || (currentUserMember && hasPermission(currentUserMember.role, 'punish'));

  const tabs = [
    { id: 'members' as const, label: 'Üyeler', icon: Users },
    { id: 'manage_members' as const, label: 'Telsiz', icon: Radio, hidden: !canModerate },
    { id: 'danger' as const, label: 'Yönetim', icon: Shield },
  ].filter(t => !t.hidden);

  const handleUpdateRole = async (member: TowerMember, newRole: TowerRole, durationHours: number | null = null) => {
    if (!db) return;
    const firestore = requireDb();
    setProcessing(true);
    try {
      const memberRef = doc(firestore, 'towerMembers', member.id);
      const updates: Record<string, unknown> = {
        role: newRole,
      };

      if (newRole === 'sefil' || newRole === 'harbis') {
        updates.originalRole = member.role === 'sefil' || member.role === 'harbis' ? member.originalRole : member.role;
        if (durationHours) {
          const end = new Date();
          end.setHours(end.getHours() + durationHours);
          updates.punishmentEnd = end;
        } else {
          updates.punishmentEnd = null;
        }
      } else {
        updates.originalRole = newRole;
        updates.punishmentEnd = null;
      }

      await updateDoc(memberRef, updates);
      setProcessing(false);
      setSelectedMember(null);
    } catch (e) {
      console.error('Rol güncelleme hatası:', e);
      setProcessing(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24, background: 'rgba(0,0,0,0.75)',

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
          background: 'linear-gradient(to right, color-mix(in srgb, var(--accent-primary) 13%, transparent), transparent)',
        }}>
          {/* Kule logosu */}
          <div style={{
            width: 44, height: 44, borderRadius: 14,
            background: 'var(--accent-primary)',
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
              {/* Bekleyen Af Talepleri Banner */}
              {amnestyRequests.length > 0 && (
                <div style={{
                  background: 'rgba(245, 158, 11, 0.08)',
                  border: '1px solid rgba(245, 158, 11, 0.25)',
                  borderRadius: 14,
                  padding: '12px 14px',
                  marginBottom: 10,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent-primary)', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', marginBottom: 8 }}>
                    <ShieldAlert size={15} /> Bekleyen Af Talepleri ({amnestyRequests.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {amnestyRequests.map(req => (
                      <div key={req.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-surface)', padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border-subtle)' }}>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 700 }}>{req.userName}</div>
                          {req.reason && <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic' }}>&quot;{req.reason}&quot;</div>}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => handleRejectAmnesty(req)} className="btn btn-ghost" style={{ height: 26, fontSize: 10, padding: '0 8px' }}>Reddet</button>
                          <button onClick={() => handleApproveAmnesty(req)} className="btn btn-success" style={{ height: 26, fontSize: 10, padding: '0 8px', fontWeight: 800 }}>Affet</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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
                  const isThisMe = member.userId === userId;
                  return (
                    <div
                      key={member.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12,
                        padding: '10px 12px', borderRadius: 12,
                        background: isThisMe ? 'var(--accent-primary-muted)' : 'var(--bg-elevated)',
                        border: `1px solid ${isThisMe ? 'rgba(249, 21, 21, 0.2)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      {/* Avatar */}
                      <div style={{
                        width: 36, height: 36, borderRadius: '50%',
                        background: member.role === 'founder' ? 'var(--accent-primary)' : 'var(--bg-hover)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0, fontSize: 14, fontWeight: 800,
                        color: member.role === 'founder' ? '#fff' : 'var(--text-secondary)',
                        fontFamily: 'Outfit, sans-serif',
                      }}>
                        {member.displayName?.substring(0, 1).toUpperCase() || member.userId.substring(0, 1).toUpperCase()}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {isThisMe ? 'Sen' : member.displayName || member.userId}
                          </span>
                          <span style={{
                            fontSize: 9, fontWeight: 800,
                            background: `${getRoleColor(member.role)}20`,
                            color: getRoleColor(member.role),
                            border: `1px solid ${getRoleColor(member.role)}40`,
                            padding: '1px 5px', borderRadius: 4, textTransform: 'uppercase'
                          }}>
                            {getRoleLabel(member.role)}
                          </span>
                        </div>
                        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {member.role === 'founder' ? 'Kule Mimarı' : (member.role === 'commander' ? 'Kule Komutanı' : 'Cadet')}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TELSİZ (MANAGE MEMBERS) TAB */}
          {activeTab === 'manage_members' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {!selectedMember ? (
                members.filter(m => m.userId !== userId).map(member => (
                   <div
                    key={member.id}
                    onClick={() => canManage(currentUserMember?.role || 'cadet', member.role, userEmail) && setSelectedMember(member)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      padding: '12px 16px', borderRadius: 16,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      cursor: canManage(currentUserMember?.role || 'cadet', member.role, userEmail) ? 'pointer' : 'default',
                      opacity: canManage(currentUserMember?.role || 'cadet', member.role, userEmail) ? 1 : 0.5,
                      transition: 'all 0.2s',
                    }}
                  >
                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>
                      {member.displayName?.substring(0, 1).toUpperCase() || member.userId.substring(0, 1).toUpperCase()}
                    </div>
                    <div style={{ flex: 1 }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{member.displayName || member.userId}</span>
                      <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
                        <span style={{ 
                          fontSize: 9, 
                          fontWeight: 700,
                          color: getRoleColor(member.role), 
                          background: `${getRoleColor(member.role)}15`, 
                          padding: '1px 4px', 
                          borderRadius: 3,
                          textTransform: 'uppercase'
                        }}>
                          {getRoleLabel(member.role)}
                        </span>
                      </div>
                    </div>
                    {canManage(currentUserMember?.role || 'cadet', member.role, userEmail) && <Settings size={14} color="var(--text-muted)" />}
                  </div>
                ))
              ) : (
                <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <button 
                    onClick={() => setSelectedMember(null)}
                    style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', padding: 0 }}
                  >
                    <ChevronLeft size={14} /> Geri Dön
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 16, borderBottom: '1px solid var(--border-subtle)' }}>
                     <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--accent-primary)', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 900 }}>
                        {selectedMember.displayName?.substring(0, 1).toUpperCase() || selectedMember.userId.substring(0, 1).toUpperCase()}
                     </div>
                     <div>
                        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{selectedMember.displayName || selectedMember.userId}</h3>
                        <p style={{ margin: 0, fontSize: 11, color: getRoleColor(selectedMember.role), fontWeight: 600 }}>{getRoleLabel(selectedMember.role)}</p>
                     </div>
                  </div>

                  {/* Role Promotion */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>RÜTBE DEĞİŞTİR</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                      {(['commander', 'officer', 'cadet'] as TowerRole[]).map(r => (
                        <button
                          key={r}
                          onClick={() => handleUpdateRole(selectedMember, r)}
                          disabled={processing || selectedMember.role === r}
                          style={{
                            padding: '10px', borderRadius: 10, border: '1px solid var(--border-subtle)',
                            background: selectedMember.role === r ? 'var(--accent-primary)' : 'rgba(255,255,255,0.03)',
                            color: selectedMember.role === r ? '#000' : '#fff',
                            fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: processing ? 0.5 : 1
                          }}
                        >
                          {getRoleLabel(r)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Punishments */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#EF4444', textTransform: 'uppercase' }}>DİSİPLİN CEZALARI</span>
                    
                    {confirmPunish ? (
                      <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 12, padding: 12 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#EF4444', marginBottom: 4 }}>
                          {confirmPunish.label} cezası uygulansın mı?
                        </div>
                        <p style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>
                          Bu işlem üyenin yetkilerini derhal kısıtlayacaktır.
                        </p>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            onClick={() => setConfirmPunish(null)}
                            className="btn btn-ghost"
                            style={{ flex: 1, height: 34, fontSize: 12 }}
                          >
                            Vazgeç
                          </button>
                          <button
                            onClick={() => {
                              handleUpdateRole(selectedMember, confirmPunish.role, confirmPunish.durationHours);
                              setConfirmPunish(null);
                            }}
                            className="btn btn-danger"
                            style={{ flex: 1, height: 34, fontSize: 12 }}
                            disabled={processing}
                          >
                            Onayla
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <button
                          onClick={() => setConfirmPunish({ role: 'sefil', durationHours: 1, label: 'Sefil Yap (Sustur)' })}
                          className="btn-danger-soft"
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px', borderRadius: 12, background: selectedMember.role === 'sefil' ? '#EF4444' : 'rgba(239,68,68,0.1)', color: selectedMember.role === 'sefil' ? '#fff' : '#EF4444', border: '1px solid rgba(239,68,68,0.2)', cursor: 'pointer' }}
                        >
                          <MicOff size={18} />
                          <span style={{ fontSize: 12, fontWeight: 700 }}>SEFİL YAP</span>
                          <span style={{ fontSize: 10, fontWeight: 400 }}>(Sadece Dinle)</span>
                        </button>
                        <button
                          onClick={() => setConfirmPunish({ role: 'harbis', durationHours: 24, label: 'Harbiş Yap (Tam Tecrit)' })}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px', borderRadius: 12, background: selectedMember.role === 'harbis' ? '#EF4444' : 'rgba(239,68,68,0.1)', color: selectedMember.role === 'harbis' ? '#fff' : '#EF4444', border: '1px solid rgba(239,68,68,0.2)', cursor: 'pointer' }}
                        >
                          <Ban size={18} />
                          <span style={{ fontSize: 12, fontWeight: 700 }}>HARBİŞ YAP</span>
                          <span style={{ fontSize: 10, fontWeight: 400 }}>(Tam Tecrit)</span>
                        </button>
                      </div>
                    )}

                    {/* Ceza Süresi Bilgisi */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.03)', padding: '8px 12px', borderRadius: 8, marginTop: 4 }}>
                      <Clock size={12} color="var(--text-muted)" />
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Ceza süresi seçilen türe göre default atanır, manuel süre seçimi yakında.</span>
                    </div>
                  </div>

                  {/* Remove Punishment */}
                  {(selectedMember.role === 'sefil' || selectedMember.role === 'harbis') && (
                    <button
                      onClick={() => handleUpdateRole(selectedMember, selectedMember.originalRole || 'cadet')}
                      style={{ padding: '12px', borderRadius: 12, background: 'var(--color-success)', color: '#fff', border: 'none', fontWeight: 800, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                    >
                      <CheckCircle size={18} /> CEZAYI KALDIR
                    </button>
                  )}
                </div>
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

              {/* Kuleyi Sil (Sahip veya General) */}
              {(isOwner || isSuper(userEmail)) && (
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
