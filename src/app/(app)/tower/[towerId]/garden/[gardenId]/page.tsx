'use client';

import { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useParams, useRouter } from 'next/navigation';
import {
  collection, onSnapshot, query, addDoc, serverTimestamp, limit, doc, orderBy,
  deleteDoc, writeBatch
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { InnerGarden, GardenMessage, TowerMember } from '@/types';
import { 
  Send, Image as ImageIcon, Smile, Paperclip, MoreVertical, Trash2, Shield, 
  ArrowLeft, MessageSquare, Castle, Leaf, Users, Sparkles, Flower2, ChevronLeft, 
  Info, CheckSquare, Square, Check, X
} from 'lucide-react';
import Link from 'next/link';
import { formatTimestamp } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useTower } from '@/providers/TowerProvider';
import { isSuper, getRoleColor, hasPermission } from '@/lib/roles';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';
import { toast } from 'sonner';

export default function GardenPage() {
  const params = useParams();
  const { towerId, gardenId } = params as { towerId: string; gardenId: string };
  const { data: session } = useSession();
  const router = useRouter();
  const { setActiveTowerId } = useTower();

  const [garden, setGarden] = useState<InnerGarden | null>(null);
  const [messages, setMessages] = useState<GardenMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [userMember, setUserMember] = useState<TowerMember | null>(null);
  const userRole = userMember?.role;

  // Silme & Seçim Modu State'leri
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  const myId = session?.user?.id || session?.user?.email;
  const canDeleteAny = hasPermission(userRole || 'cadet', 'delete_messages', session?.user?.email);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveTowerId(towerId);
    
    // Fetch user role
    if (db && (session?.user?.id || session?.user?.email)) {
      const userId = session.user.id || session.user.email || '';
      const memberId = `${towerId}_${userId}`;
      const unsub = onSnapshot(doc(db, 'towerMembers', memberId), (snap) => {
        if (snap.exists()) setUserMember(snap.data() as TowerMember);
      });
      return () => unsub();
    }
    // Oturum nesnesi her yenilemede değişir; yalnızca kimlik değişince yeniden dinle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [towerId, gardenId, setActiveTowerId, session?.user?.id, session?.user?.email]);

  // Bahçe bilgilerini ve mesajları getir
  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const gardenRef = doc(db, 'innerGardens', gardenId);
    const unsubGarden = onSnapshot(gardenRef, (snap) => {
      if (snap.exists()) {
        setGarden({ id: snap.id, ...snap.data() } as InnerGarden);
      }
    });

    const q = query(
      collection(db, 'innerGardens', gardenId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );

    const unsubMessages = onSnapshot(q, (snap) => {
      const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() }) as GardenMessage).reverse();
      setMessages(msgs);
      setLoading(false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    });

    return () => {
      unsubGarden();
      unsubMessages();
    };
  }, [gardenId]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = input.trim();
    if (!content || !session || sending || (userRole === 'harbis' && !isSuper(session?.user?.email))) return;
    if (!db) return;

    setSending(true);
    setInput('');

    try {
      await addDoc(collection(db, 'innerGardens', gardenId, 'messages'), {
        gardenId,
        senderId: session.user.id || session.user.email,
        senderEmail: session.user.email,
        senderName: session.user.nickname || session.user.name,
        senderImage: session.user.image,
        senderRole: isSuper(session.user.email) ? 'general' : (userRole || 'cadet'),
        content,
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('Mesaj gönderilemedi:', e);
    } finally {
      setSending(false);
    }
  };

  // Tekli Mesaj Silme
  const handleDeleteSingle = async (msgId: string) => {
    if (!db) return;

    try {
      await deleteDoc(doc(db, 'innerGardens', gardenId, 'messages', msgId));
      toast.success('Mesaj silindi.');
    } catch (err) {
      console.error('Mesaj silinemedi:', err);
      toast.error('Mesaj silinirken hata oluştu.');
    }
  };

  // Çoklu Mesaj Silme (Batch)
  const handleDeleteSelected = async () => {
    if (selectedMsgIds.length === 0 || deleting) return;
    const firestore = db;
    if (!firestore) return;

    setDeleting(true);
    try {
      const batch = writeBatch(firestore);
      selectedMsgIds.forEach((id) => {
        batch.delete(doc(firestore, 'innerGardens', gardenId, 'messages', id));
      });
      await batch.commit();
      toast.success(`${selectedMsgIds.length} mesaj başarıyla silindi.`);
      setSelectedMsgIds([]);
      setSelectionMode(false);
    } catch (err) {
      console.error('Mesajlar silinemedi:', err);
      toast.error('Mesajlar silinemedi.');
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedMsgIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    if (selectedMsgIds.length === messages.length) {
      setSelectedMsgIds([]);
    } else {
      setSelectedMsgIds(messages.map(m => m.id));
    }
  };

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-muted)' }}>Bahçe yükleniyor...</p>
      </div>
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
      {/* Header */}
      <div style={{ 
        padding: '14px 20px', 
        borderBottom: '1px solid var(--border-subtle)', 
        background: 'rgba(255,255,255,0.02)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link href={`/tower/${towerId}`} className="btn btn-icon btn-ghost" style={{ width: 36, height: 36 }}>
            <ChevronLeft size={20} />
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ 
              width: 36, 
              height: 36, 
              borderRadius: 10, 
              background: 'rgba(16,185,129,0.1)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              border: '1px solid rgba(16,185,129,0.2)'
            }}>
              <Leaf size={18} color="#10B981" />
            </div>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 800, margin: 0 }}>{garden?.name}</h2>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>İç Bahçe • {messages.length} mesaj</p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {canDeleteAny && (
            <button 
              onClick={() => {
                setSelectionMode(!selectionMode);
                setSelectedMsgIds([]);
              }} 
              className={`btn btn-sm ${selectionMode ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px' }}
            >
              {selectionMode ? <X size={14} /> : <CheckSquare size={14} />}
              <span>{selectionMode ? 'Vazgeç' : 'Mesajları Yönet'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Çoklu Silme Barı */}
      {selectionMode && (
        <div style={{
          padding: '10px 20px',
          background: 'rgba(239, 68, 68, 0.08)',
          borderBottom: '1px solid rgba(239, 68, 68, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 10
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
              {selectedMsgIds.length} mesaj seçildi
            </span>
            <button 
              onClick={selectAll} 
              className="btn btn-ghost btn-sm"
              style={{ fontSize: 12, padding: '4px 8px' }}
            >
              {selectedMsgIds.length === messages.length ? 'Seçimi Kaldır' : 'Tümünü Seç'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={handleDeleteSelected}
              disabled={selectedMsgIds.length === 0 || deleting}
              className="btn btn-danger btn-sm"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                fontSize: 12,
                fontWeight: 700,
                opacity: selectedMsgIds.length === 0 ? 0.5 : 1
              }}
            >
              <Trash2 size={14} />
              <span>Seçilenleri Sil ({selectedMsgIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px', position: 'relative' }}>
        <KuleliWaveSilhouette 
          color="#10B981" 
          shadowColor="rgba(16, 185, 129, 0.25)" 
          height="320px"
          opacityMultiplier={1.5}
        />
        <div style={{ maxWidth: 800, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20, position: 'relative', zIndex: 1 }}>
          {/* Garden Intro */}
          <div style={{ textAlign: 'center', padding: '40px 0', borderBottom: '1px solid var(--border-subtle)', marginBottom: 16 }}>
            <Sparkles size={40} color="var(--accent-primary)" style={{ marginBottom: 12, opacity: 0.5 }} />
            <h3 style={{ fontSize: 22, fontWeight: 900, marginBottom: 8 }}>{garden?.name} Bahçesine Hoş Geldin</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>{garden?.description || 'Bu bahçede huzur dolu sohbetler seni bekliyor.'}</p>
          </div>

          {messages.map((msg, i) => {
            const isMe = msg.senderId === myId;
            const showAvatar = i === 0 || messages[i - 1].senderId !== msg.senderId;
            const isSelected = selectedMsgIds.includes(msg.id);
            const canDeleteThis = canDeleteAny || isMe;

            return (
              <div 
                key={msg.id} 
                className="group message-row"
                style={{ 
                  display: 'flex', 
                  gap: 12, 
                  flexDirection: isMe ? 'row-reverse' : 'row',
                  alignItems: 'flex-start',
                  padding: selectionMode ? '4px 8px' : '0',
                  borderRadius: 12,
                  background: isSelected ? 'rgba(239, 68, 68, 0.08)' : 'transparent',
                  cursor: selectionMode ? 'pointer' : 'default',
                  transition: 'background 0.15s ease'
                }}
                onClick={() => {
                  if (selectionMode) toggleSelect(msg.id);
                }}
              >
                {/* Selection Checkbox */}
                {selectionMode && (
                  <div style={{ alignSelf: 'center', padding: '0 4px' }}>
                    <div style={{
                      width: 18,
                      height: 18,
                      borderRadius: 6,
                      border: isSelected ? '2px solid #EF4444' : '2px solid var(--border-subtle)',
                      background: isSelected ? '#EF4444' : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#fff',
                      fontSize: 10
                    }}>
                      {isSelected && <Check size={12} strokeWidth={3} />}
                    </div>
                  </div>
                )}

                <div style={{ width: 36, flexShrink: 0 }}>
                  {showAvatar && (
                    <Link href={`/profile/${msg.senderId}`} style={{ textDecoration: 'none' }}>
                      <div style={{ 
                        width: 36, 
                        height: 36, 
                        borderRadius: 12, 
                        background: 'linear-gradient(135deg, var(--accent-primary), #d97706)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        fontWeight: 800,
                        color: '#000',
                        cursor: 'pointer'
                      }}>
                        <UserAvatar seed={msg.senderId || msg.senderName} size={36} />
                      </div>
                    </Link>
                  )}
                </div>

                <div style={{ 
                  maxWidth: '70%', 
                  display: 'flex', 
                  flexDirection: 'column',
                  alignItems: isMe ? 'flex-end' : 'flex-start',
                  position: 'relative'
                }}>
                  {showAvatar && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                      <Link 
                        href={`/profile/${msg.senderId}`} 
                        style={{ 
                          fontSize: 13, 
                          fontWeight: 700, 
                          color: 'inherit', 
                          textDecoration: 'none',
                          cursor: 'pointer' 
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                        onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                      >
                        {msg.senderName}
                      </Link>
                      {isSuper(msg.senderEmail) && (
                        <span style={{ 
                          fontSize: '10px', 
                          fontWeight: 800, 
                          color: '#22D3EE', 
                          background: 'rgba(34, 211, 238, 0.1)',
                          padding: '1px 6px',
                          borderRadius: '4px',
                          border: '1px solid rgba(34, 211, 238, 0.3)',
                          textTransform: 'uppercase'
                        }}>General</span>
                      )}
                      <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        {msg.createdAt?.toDate ? formatTimestamp(msg.createdAt.toDate()) : ''}
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: isMe ? 'row-reverse' : 'row' }}>
                    <div style={{ 
                      padding: '10px 15px', 
                      borderRadius: 16,
                      borderTopLeftRadius: !isMe && showAvatar ? 4 : 16,
                      borderTopRightRadius: isMe && showAvatar ? 4 : 16,
                      background: isMe ? 'var(--accent-primary)' : 'rgba(255,255,255,0.05)',
                      color: isMe ? '#000' : 'var(--text-primary)',
                      fontSize: 13.5,
                      lineHeight: 1.5,
                      boxShadow: isMe ? '0 4px 12px rgba(245,158,11,0.2)' : 'none'
                    }}>
                      {msg.content}
                    </div>

                    {/* Tekli Silme Butonu (Hover) */}
                    {!selectionMode && canDeleteThis && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSingle(msg.id);
                        }}
                        title="Mesajı Sil"
                        className="btn btn-icon btn-ghost delete-hover-btn"
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 8,
                          color: '#EF4444',
                          background: 'rgba(239, 68, 68, 0.08)',
                          opacity: 0.7,
                          transition: 'opacity 0.15s, transform 0.15s',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                        onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.7')}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Box */}
      <div style={{ 
        padding: '16px 24px', 
        borderTop: '1px solid var(--border-subtle)', 
        background: 'rgba(255,255,255,0.01)',
        display: 'flex',
        alignItems: 'center',
        gap: 12
      }}>
        <form onSubmit={sendMessage} style={{ flex: 1, display: 'flex', gap: 10 }}>
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={userRole === 'harbis' && !isSuper(session?.user?.email) ? 'Harbiş cezasındasınız, mesaj yazamazsınız' : `${garden?.name} bahçesine bir mesaj fısılda...`}
            disabled={userRole === 'harbis' && !isSuper(session?.user?.email)}
            style={{
              flex: 1,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 14,
              padding: '12px 18px',
              color: 'var(--text-primary)',
              fontSize: 14,
              outline: 'none'
            }}
          />
          <button 
            type="submit" 
            disabled={!input.trim() || sending || (userRole === 'harbis' && !isSuper(session?.user?.email))}
            className="btn btn-primary"
            style={{
              padding: '0 20px',
              borderRadius: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              fontWeight: 800
            }}
          >
            <Send size={16} />
            <span>Gönder</span>
          </button>
        </form>
      </div>
    </div>
  );
}
