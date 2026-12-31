'use client';

import { useState, useEffect, useRef } from 'react';
import { 
  collection, query, orderBy, limit, onSnapshot, addDoc, serverTimestamp,
  deleteDoc, writeBatch, doc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';
import { MessageSquare, Send, Sparkles, Trash2, CheckSquare, X, Check } from 'lucide-react';
import Link from 'next/link';
import { formatTimestamp } from '@/lib/utils';
import { isRootCommander, isSuper, getRoleLabel, getRoleColor, hasPermission } from '@/lib/roles';
import { toast } from 'sonner';
import type { TowerRole } from '@/types';

interface FoyerChatProps {
  towerId: string;
  userRole?: string;
}

interface FoyerMessage {
  id: string;
  text?: string;
  senderId?: string;
  senderEmail?: string;
  senderName?: string;
  senderRole?: string;
  type?: 'system' | 'message';
  createdAt?: { toDate?: () => Date };
}

export function FoyerChat({ towerId, userRole }: FoyerChatProps) {
  const { data: session } = useSession();
  const [messages, setMessages] = useState<FoyerMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Silme & Çoklu Seçim Durumu
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  const myId = session?.user?.id || session?.user?.email;
  const canAnnounce = isSuper(session?.user?.email) || userRole === 'founder' || userRole === 'commander' || userRole === 'officer';
  const canDeleteAny = hasPermission((userRole as TowerRole) || 'cadet', 'delete_messages', session?.user?.email);

  useEffect(() => {
    if (!db) return;
    const firestore = db;
    const q = query(
      collection(firestore, 'towers', towerId, 'foyerMessages'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const unsub = onSnapshot(q, (snap) => {
      setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() })).reverse());
      setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    });

    return () => unsub();
  }, [towerId]);

  const sendMessage = async () => {
    if (!input.trim() || !session || sending || !canAnnounce) return;
    if (!db) {
      toast.error('Firebase yapılandırması kullanılamıyor.');
      return;
    }
    const firestore = db;
    setSending(true);
    try {
      await addDoc(collection(firestore, 'towers', towerId, 'foyerMessages'), {
        text: input.trim(),
        senderId: session.user.id || session.user.email,
        senderEmail: session.user.email,
        senderName: session.user.nickname || session.user.name,
        senderRole: isSuper(session.user.email) ? 'general' : (userRole || 'cadet'),
        createdAt: serverTimestamp(),
      });
      setInput('');
    } catch (e) {
      console.error(e);
    } finally {
      setSending(false);
    }
  };

  // Tekli Mesaj Silme
  const handleDeleteSingle = async (msgId: string) => {
    if (!db) return;
    const firestore = db;
    try {
      await deleteDoc(doc(firestore, 'towers', towerId, 'foyerMessages', msgId));
      toast.success('Mesaj silindi.');
    } catch (err) {
      console.error('Mesaj silinemedi:', err);
      toast.error('Mesaj silinirken hata oluştu.');
    }
  };

  // Çoklu Mesaj Silme (Batch)
  const handleDeleteSelected = async () => {
    if (selectedMsgIds.length === 0 || deleting) return;
    if (!db) return;
    const firestore = db;
    setDeleting(true);
    try {
      const batch = writeBatch(firestore);
      selectedMsgIds.forEach((id) => {
        batch.delete(doc(firestore, 'towers', towerId, 'foyerMessages', id));
      });
      await batch.commit();
      toast.success(`${selectedMsgIds.length} mesaj silindi.`);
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

  return (
    <div style={{ 
      display: 'flex', 
      flexDirection: 'column', 
      height: '500px', 
      background: 'var(--bg-secondary)', 
      borderRadius: '24px', 
      border: '1px solid var(--border-subtle)',
      overflow: 'hidden',
      position: 'relative'
    }}>
      {/* Header Bar with Manage Messages button */}
      <div style={{
        padding: '12px 18px',
        borderBottom: '1px solid var(--border-subtle)',
        background: 'rgba(255,255,255,0.02)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MessageSquare size={16} color="var(--accent-primary)" />
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Fuaye Sohbeti</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>({messages.length})</span>
        </div>

        {canDeleteAny && (
          <button
            onClick={() => {
              setSelectionMode(!selectionMode);
              setSelectedMsgIds([]);
            }}
            className={`btn btn-sm ${selectionMode ? 'btn-secondary' : 'btn-ghost'}`}
            style={{ fontSize: 11.5, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            {selectionMode ? <X size={13} /> : <CheckSquare size={13} />}
            <span>{selectionMode ? 'Vazgeç' : 'Mesajları Yönet'}</span>
          </button>
        )}
      </div>

      {/* Çoklu Silme Barı */}
      {selectionMode && (
        <div style={{
          padding: '8px 16px',
          background: 'rgba(239, 68, 68, 0.08)',
          borderBottom: '1px solid rgba(239, 68, 68, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 10
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
              {selectedMsgIds.length} seçildi
            </span>
            <button 
              onClick={selectAll} 
              className="btn btn-ghost btn-sm"
              style={{ fontSize: 11, padding: '2px 6px' }}
            >
              {selectedMsgIds.length === messages.length ? 'Temizle' : 'Tümünü Seç'}
            </button>
          </div>

          <button
            onClick={handleDeleteSelected}
            disabled={selectedMsgIds.length === 0 || deleting}
            className="btn btn-danger btn-sm"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              fontSize: 11.5,
              fontWeight: 700,
              opacity: selectedMsgIds.length === 0 ? 0.5 : 1
            }}
          >
            <Trash2 size={13} />
            <span>Sil ({selectedMsgIds.length})</span>
          </button>
        </div>
      )}

      {/* Messages Area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {messages.map((msg) => {
          const isMe = msg.senderId === myId;
          const isSelected = selectedMsgIds.includes(msg.id);
          const canDeleteThis = canDeleteAny || isMe;

          return (
            <div 
              key={msg.id} 
              style={{ 
                alignSelf: isMe ? 'flex-end' : 'flex-start', 
                maxWidth: '85%',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexDirection: isMe ? 'row-reverse' : 'row',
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
                <div style={{ alignSelf: 'center' }}>
                  <div style={{
                    width: 16,
                    height: 16,
                    borderRadius: 5,
                    border: isSelected ? '2px solid #EF4444' : '2px solid var(--border-subtle)',
                    background: isSelected ? '#EF4444' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                    fontSize: 9
                  }}>
                    {isSelected && <Check size={11} strokeWidth={3} />}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: isMe ? 'flex-end' : 'flex-start' }}>
                {msg.type === 'system' ? (
                  <div style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    background: 'rgba(255,255,255,0.03)',
                    color: 'var(--text-muted)',
                    fontSize: '12px',
                    fontStyle: 'italic',
                    borderLeft: '2px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}>
                    <Sparkles size={14} color="var(--accent-primary)" />
                    {msg.text}
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <Link 
                        href={`/profile/${msg.senderId}`} 
                        style={{ 
                          textDecoration: 'none', 
                          color: isMe ? 'var(--accent-primary)' : 'inherit',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                        onMouseEnter={(e: React.MouseEvent<HTMLAnchorElement>) => (e.currentTarget.style.textDecoration = 'underline')}
                        onMouseLeave={(e: React.MouseEvent<HTMLAnchorElement>) => (e.currentTarget.style.textDecoration = 'none')}
                      >
                        {msg.senderName}
                      </Link>
                      {isSuper(msg.senderEmail) && !isRootCommander(msg.senderEmail) && (
                        <span style={{ 
                          fontSize: '10px', 
                          fontWeight: 800, 
                          color: getRoleColor('general', msg.senderEmail), 
                          background: `${getRoleColor('general', msg.senderEmail)}15`,
                          padding: '1px 6px',
                          borderRadius: '4px',
                          border: `1px solid ${getRoleColor('general', msg.senderEmail)}30`,
                          textTransform: 'uppercase'
                        }}>{getRoleLabel((msg.senderRole as TowerRole) || 'cadet', msg.senderEmail)}</span>
                      )}
                      <span>{msg.createdAt?.toDate ? formatTimestamp(msg.createdAt.toDate()) : ''}</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexDirection: isMe ? 'row-reverse' : 'row' }}>
                      <div style={{ 
                        padding: '10px 16px', 
                        borderRadius: '14px', 
                        background: isMe ? 'var(--accent-primary-muted)' : 'var(--bg-elevated)',
                        color: 'var(--text-primary)',
                        fontSize: '13px',
                        border: isMe ? '1px solid var(--accent-primary-muted)' : '1px solid var(--border-subtle)',
                      }}>
                        {msg.text}
                      </div>

                      {/* Tekli Silme Butonu (Hover) */}
                      {!selectionMode && canDeleteThis && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSingle(msg.id);
                          }}
                          title="Mesajı Sil"
                          className="btn btn-icon btn-ghost"
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 6,
                            color: '#EF4444',
                            background: 'rgba(239, 68, 68, 0.08)',
                            opacity: 0.6,
                            transition: 'opacity 0.15s',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                          onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.6')}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {messages.length === 0 && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: 0.3, gap: '12px' }}>
             <MessageSquare size={32} />
             <div style={{ textAlign: 'center' }}>
                <p style={{ margin: 0, fontWeight: 700, fontSize: '14px' }}>Kulenin girişindesin.</p>
                <p style={{ margin: 0, fontSize: '12px' }}>İlk duyuruyu veya mesajı sen paylaş!</p>
             </div>
          </div>
        )}
        <div ref={scrollRef} />
      </div>

      {/* Input Area */}
      {canAnnounce ? (
        <div style={{ 
          padding: '16px 20px', 
          borderTop: '1px solid var(--border-subtle)', 
          background: 'rgba(255,255,255,0.01)',
          display: 'flex', 
          gap: '12px',
          alignItems: 'center'
        }}>
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
            placeholder="Kuleye seslen..." 
            style={{
              flex: 1,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '12px',
              padding: '10px 16px',
              color: 'var(--text-primary)',
              fontSize: '13px',
              outline: 'none'
            }}
          />
          <button 
            onClick={sendMessage}
            disabled={!input.trim() || sending}
            className="btn btn-primary"
            style={{ 
              borderRadius: '12px', 
              padding: '10px 18px', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '6px',
              fontWeight: 800,
              fontSize: '13px'
            }}
          >
            <Send size={15} />
            <span>Gönder</span>
          </button>
        </div>
      ) : (
        <div style={{
          padding: '12px 20px',
          borderTop: '1px solid var(--border-subtle)',
          background: 'rgba(255,255,255,0.01)',
          color: 'var(--text-muted)',
          fontSize: '12px',
          textAlign: 'center'
        }}>
          Fuayede sadece Komutanlar ve Yetkililer anons yapabilir.
        </div>
      )}
    </div>
  );
}
