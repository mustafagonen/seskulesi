'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useSession } from 'next-auth/react';
import {
  collection, onSnapshot, query, orderBy, addDoc,
  serverTimestamp, where, getDocs, doc, setDoc, limit
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Conversation, PrivateMessage } from '@/types';
import { MessageSquare, Send, Search, Plus, ArrowLeft, AlertCircle, ExternalLink } from 'lucide-react';
import { getInitials, formatTimestamp } from '@/lib/utils';

export default function MessagesPage() {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.name || 'Kullanıcı';

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showNewDM, setShowNewDM] = useState(false);
  const [indexError, setIndexError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;

    let unsub: (() => void) | null = null;
    let fallbackUnsub: (() => void) | null = null;

    const startListener = (useOrder: boolean) => {
      const q = useOrder
        ? query(
            collection(db, 'conversations'),
            where('participants', 'array-contains', userId),
            orderBy('lastMessageAt', 'desc')
          )
        : query(
            collection(db, 'conversations'),
            where('participants', 'array-contains', userId)
          );

      return onSnapshot(
        q,
        (snap) => {
          const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Conversation[];
          if (!useOrder) {
            // Bellekte sıralama yap (İndeks hazır olana kadar)
            data.sort((a, b) => (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0));
          }
          setConversations(data);
          setLoading(false);
          setIndexError(null);
        },
        (error: any) => {
          if (error.code === 'failed-precondition' && useOrder) {
            console.warn('Firestore İndeksi Eksik. Bellekte sıralamaya geçiliyor...');
            setIndexError(error.message);
            // Mevcut (hatalı) dinleyiciyi kapat ve fallback başlat
            if (unsub) unsub();
            fallbackUnsub = startListener(false);
          } else {
            console.error('Firestore Dinleyici Hatası:', error);
            setLoading(false);
          }
        }
      );
    };

    unsub = startListener(true);

    return () => {
      if (unsub) unsub();
      if (fallbackUnsub) fallbackUnsub();
    };
  }, [userId]);

  const activeConv = conversations.find((c) => c.id === activeConvId);

  return (
    <div style={{ height: '100%', display: 'flex', overflow: 'hidden', background: 'var(--bg-primary)' }}>
      <div
        style={{
          width: 320,
          borderRight: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-surface)',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            padding: '24px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <h2
            style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: '18px',
              fontWeight: 900,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              margin: 0
            }}
          >
            <div style={{ padding: '6px', background: 'var(--accent-primary-muted)', borderRadius: '10px' }}>
              <MessageSquare size={18} color="var(--accent-primary)" />
            </div>
            MESAJLAR
          </h2>
          <button
            onClick={() => setShowNewDM(true)}
            style={{ 
              width: '40px', 
              height: '40px', 
              borderRadius: '12px', 
              background: 'rgba(245, 158, 11, 0.1)', 
              border: '1px solid rgba(245, 158, 11, 0.2)', 
              color: 'var(--accent-primary)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              cursor: 'pointer',
              transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
              boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(245, 158, 11, 0.15)';
              e.currentTarget.style.transform = 'scale(1.05)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(245, 158, 11, 0.1)';
              e.currentTarget.style.transform = 'scale(1)';
            }}
            title="Yeni mesaj"
          >
            <Plus size={20} strokeWidth={2.5} />
          </button>
        </div>

        {indexError && (
          <div style={{ padding: '16px', background: 'rgba(239,68,68,0.05)', borderBottom: '1px solid rgba(239,68,68,0.1)' }}>
             <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <AlertCircle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)', lineHeight: '1.4' }}>
                  <strong>İndeks Hazırlanıyor:</strong> Mesajlar şu an geçici olarak bellekte sıralanıyor. 
                  {indexError.includes('https://') && (
                    <a href={indexError.split('https://')[1].split(' ')[0] ? 'https://' + indexError.split('https://')[1].split(' ')[0] : '#'} target="_blank" style={{ color: 'var(--accent-primary)', display: 'block', marginTop: '4px', textDecoration: 'underline' }}>
                      Buradan oluşturabilirsin <ExternalLink size={10} style={{ display: 'inline' }} />
                    </a>
                  )}
                </div>
             </div>
          </div>
        )}

        <div style={{ flex: 1, overflowY: 'auto', padding: '12px' }}>
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[1, 2, 3].map((i) => (
                <div key={i} style={{ height: '72px', background: 'rgba(255,255,255,0.02)', borderRadius: '16px' }} />
              ))}
            </div>
          )}

          {!loading && conversations.length === 0 && (
            <div style={{ padding: '64px 20px', textAlign: 'center', opacity: 0.3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
              <MessageSquare size={48} />
              <p style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>Gelen kutusu boş.</p>
            </div>
          )}

          {conversations.map((conv) => {
            const otherId = conv.participants.find((p) => p !== userId) || '';
            const otherName = conv.participantNames[otherId] || 'Kullanıcı';
            const isActive = conv.id === activeConvId;

            return (
              <button
                key={conv.id}
                onClick={() => setActiveConvId(conv.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '16px',
                  borderRadius: '16px',
                  background: isActive ? 'rgba(245,158,11,0.08)' : 'transparent',
                  border: isActive ? '1px solid rgba(245,158,11,0.15)' : '1px solid transparent',
                  cursor: 'pointer',
                  textAlign: 'left',
                  marginBottom: '8px',
                  transition: 'all 0.2s',
                }}
              >
                <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', fontWeight: 900, color: 'var(--accent-primary)', flexShrink: 0, border: '1px solid rgba(255,255,255,0.05)' }}>
                  {getInitials(otherName)}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)', marginBottom: '4px' }}>
                    {otherName}
                  </div>
                  {conv.lastMessage && (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {conv.lastMessage}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {activeConv && activeConvId ? (
          <ConversationView
            conversationId={activeConvId}
            conversation={activeConv}
            userId={userId}
            userName={userName}
          />
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '32px', color: 'var(--text-muted)' }}>
            <div style={{ width: '120px', height: '120px', borderRadius: '40px', background: 'rgba(255,255,255,0.02)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <MessageSquare size={56} style={{ opacity: 0.1 }} />
            </div>
            <div style={{ textAlign: 'center' }}>
               <p style={{ fontSize: '18px', fontWeight: 900, color: 'white', margin: '0 0 8px' }}>Sohbet Başlat</p>
               <p style={{ fontSize: '14px', margin: 0, opacity: 0.5 }}>Soldaki menüden birini seç veya yeni mesaj oluştur.</p>
            </div>
            <button
               onClick={() => setShowNewDM(true)}
               style={{ 
                 height: '56px', 
                 padding: '0 40px', 
                 borderRadius: '18px', 
                 background: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)', 
                 color: '#000', 
                 fontWeight: 900, 
                 fontSize: '15px', 
                 border: 'none', 
                 cursor: 'pointer', 
                 boxShadow: '0 12px 24px rgba(245,158,11,0.3), inset 0 2px 4px rgba(255,255,255,0.3)',
                 display: 'flex',
                 alignItems: 'center',
                 gap: '12px',
                 transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                 letterSpacing: '0.05em',
                 fontFamily: 'Outfit, sans-serif'
               }}
               onMouseEnter={(e) => {
                 e.currentTarget.style.transform = 'translateY(-4px) scale(1.02)';
                 e.currentTarget.style.boxShadow = '0 15px 30px rgba(245,158,11,0.4), inset 0 2px 4px rgba(255,255,255,0.3)';
               }}
               onMouseLeave={(e) => {
                 e.currentTarget.style.transform = 'translateY(0) scale(1)';
                 e.currentTarget.style.boxShadow = '0 12px 24px rgba(245,158,11,0.3), inset 0 2px 4px rgba(255,255,255,0.3)';
               }}
            >
              <Plus size={20} strokeWidth={3} /> YENİ MESAJ
            </button>
          </div>
        )}
      </div>

      {showNewDM && (
        <NewDMModal
          onClose={() => setShowNewDM(false)}
          userId={userId}
          userName={userName}
          onConversationCreated={(id) => {
            setActiveConvId(id);
            setShowNewDM(false);
          }}
        />
      )}
    </div>
  );
}

function ConversationView({
  conversationId,
  conversation,
  userId,
  userName,
}: {
  conversationId: string;
  conversation: Conversation;
  userId: string;
  userName: string;
}) {
  const [messages, setMessages] = useState<PrivateMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const otherId = conversation.participants.find((p) => p !== userId) || '';
  const otherName = conversation.participantNames[otherId] || 'Kullanıcı';

  useEffect(() => {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(200)
    );

    const unsub = onSnapshot(q, (snap) => {
      const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as PrivateMessage[];
      setMessages(msgs);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });

    return () => unsub();
  }, [conversationId]);

  const sendMessage = async () => {
    const content = input.trim();
    if (!content || sending) return;
    setSending(true);
    setInput('');

    try {
      await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
        conversationId,
        senderId: userId,
        senderName: userName,
        content,
        createdAt: serverTimestamp(),
        read: false,
      });

      await setDoc(
        doc(db, 'conversations', conversationId),
        { lastMessage: content, lastMessageAt: serverTimestamp() },
        { merge: true }
      );
    } catch (e) {
      console.error('Mesaj gönderilemedi:', e);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px', fontWeight: 900, color: 'var(--accent-primary)', border: '1px solid rgba(255,255,255,0.05)' }}>
            {getInitials(otherName)}
          </div>
          <div>
             <h3 style={{ fontSize: '16px', fontWeight: 900, margin: 0, color: 'white' }}>{otherName}</h3>
             <div style={{ fontSize: '10px', color: '#10B981', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', marginTop: '2px' }}>AKTİF BAĞLANTI</div>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '32px 24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {messages.map((msg) => {
          const isOwn = msg.senderId === userId;
          return (
            <div key={msg.id} style={{ display: 'flex', justifyContent: isOwn ? 'flex-end' : 'flex-start' }}>
              <div style={{ maxWidth: '65%', padding: '14px 18px', borderRadius: isOwn ? '20px 20px 4px 20px' : '20px 20px 20px 4px', background: isOwn ? 'var(--accent-primary)' : 'rgba(255,255,255,0.05)', color: isOwn ? 'black' : 'white', boxShadow: isOwn ? '0 8px 24px rgba(245,158,11,0.2)' : 'none' }}>
                <p style={{ margin: 0, fontSize: '14px', fontWeight: 500, lineHeight: '1.6' }}>{msg.content}</p>
                <div style={{ fontSize: '10px', marginTop: '6px', opacity: 0.5, textAlign: 'right', fontWeight: 700 }}>
                  {msg.createdAt?.toDate ? formatTimestamp(msg.createdAt.toDate()) : ''}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div style={{ padding: '24px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
        <div style={{ display: 'flex', gap: '12px', background: 'rgba(255,255,255,0.03)', padding: '8px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.05)' }}>
          <input
            type="text"
            placeholder={`${otherName} ile mesajlaş...`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendMessage()}
            style={{ flex: 1, background: 'transparent', border: 'none', color: 'white', padding: '0 16px', outline: 'none', fontSize: '14px' }}
            maxLength={1000}
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || sending}
            style={{ width: '44px', height: '44px', borderRadius: '14px', background: 'var(--accent-primary)', color: 'black', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: !input.trim() || sending ? 0.3 : 1 }}
          >
            <Send size={18} />
          </button>
        </div>
      </div>
    </>
  );
}

function NewDMModal({
  onClose,
  userId,
  userName,
  onConversationCreated,
}: {
  onClose: () => void;
  userId: string;
  userName: string;
  onConversationCreated: (id: string) => void;
}) {
  const [recipientEmail, setRecipientEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleStart = async () => {
    const email = recipientEmail.trim().toLowerCase();
    if (!email) return;
    if (email === userId.toLowerCase()) {
      setError('Kendinize mesaj gönderemezsiniz.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // 1. Önce bu e-posta ile mevcut bir konuşma var mı kontrol et (Tekil sorgu)
      const q = query(
        collection(db, 'conversations'),
        where('participants', 'array-contains', userId)
      );
      
      const snap = await getDocs(q);
      const existingConv = snap.docs.find(doc => {
        const participants = doc.data().participants as string[];
        return participants.includes(email);
      });

      if (existingConv) {
        onConversationCreated(existingConv.id);
        return;
      }

      // 2. Mevcut konuşma yoksa yeni oluştur
      const convRef = await addDoc(collection(db, 'conversations'), {
        participants: [userId, email],
        participantNames: { 
          [userId]: userName, 
          [email]: email.split('@')[0] // Varsayılan isim olarak mail başını kullan
        },
        participantPhotos: {},
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
        lastMessage: 'Konuşma başlatıldı.'
      });

      onConversationCreated(convRef.id);
    } catch (e: any) {
      console.error('Konuşma başlatma hatası:', e);
      setError('İşlem tamamlanamadı. Lütfen e-postayı kontrol edip tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(12px)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ width: '100%', maxWidth: 400, borderRadius: '32px', padding: '40px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', boxShadow: '0 32px 64px rgba(0,0,0,0.5)' }}>
        <h2 style={{ fontSize: '24px', fontWeight: 900, color: 'white', margin: '0 0 8px' }}>Yeni Mesaj</h2>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '32px' }}>Kullanıcının e-posta adresini girerek sohbete başla.</p>

        <input
          type="email"
          placeholder="ornek@gmail.com"
          value={recipientEmail}
          onChange={(e) => { setRecipientEmail(e.target.value); setError(''); }}
          onKeyDown={(e) => e.key === 'Enter' && handleStart()}
          style={{ width: '100%', padding: '16px 20px', borderRadius: '16px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.05)', color: 'white', outline: 'none', fontSize: '15px', boxSizing: 'border-box' }}
          autoFocus
        />

        {error && (
          <p style={{ fontSize: '12px', color: '#EF4444', marginTop: '12px', fontWeight: 600 }}>{error}</p>
        )}

        <div style={{ display: 'flex', gap: '12px', marginTop: '40px' }}>
          <button onClick={onClose} style={{ flex: 1, height: '56px', borderRadius: '16px', background: 'transparent', border: 'none', color: 'var(--text-muted)', fontWeight: 700, cursor: 'pointer' }}>İPTAL</button>
          <button
            onClick={handleStart}
            disabled={!recipientEmail.trim() || loading}
            style={{ 
              flex: 2, 
              height: '56px', 
              borderRadius: '18px', 
              background: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)', 
              border: 'none', 
              color: '#000', 
              fontWeight: 900, 
              cursor: 'pointer', 
              opacity: !recipientEmail.trim() || loading ? 0.3 : 1,
              transition: 'all 0.2s',
              boxShadow: !recipientEmail.trim() || loading ? 'none' : '0 12px 24px rgba(245,158,11,0.25)'
            }}
          >
            {loading ? 'YÜKLENİYOR...' : 'MESAJ BAŞLAT'}
          </button>
        </div>
      </div>
    </div>
  );
}
