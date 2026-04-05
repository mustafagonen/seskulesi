'use client';

import { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import {
  collection, onSnapshot, query, orderBy, addDoc,
  serverTimestamp, where, getDocs, doc, setDoc, limit
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Conversation, PrivateMessage } from '@/types';
import { MessageSquare, Send, Search, Plus, ArrowLeft } from 'lucide-react';
import { getInitials, formatTimestamp } from '@/lib/utils';

export default function MessagesPage() {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.name || 'Kullanıcı';

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newRecipient, setNewRecipient] = useState('');
  const [showNewDM, setShowNewDM] = useState(false);

  useEffect(() => {
    if (!userId) return;

    const q = query(
      collection(db, 'conversations'),
      where('participants', 'array-contains', userId),
      orderBy('lastMessageAt', 'desc')
    );

    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Conversation[];
      setConversations(data);
      setLoading(false);
    });

    return () => unsub();
  }, [userId]);

  const activeConv = conversations.find((c) => c.id === activeConvId);

  return (
    <div style={{ height: '100%', display: 'flex', overflow: 'hidden' }}>
      {/* Sol panel — konuşma listesi */}
      <div
        style={{
          width: 280,
          borderRight: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-surface)',
          flexShrink: 0,
        }}
      >
        {/* Başlık */}
        <div
          style={{
            padding: '16px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <h2
            style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: '0.95rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <MessageSquare size={16} color="var(--accent-primary)" />
            Özel Mesajlar
          </h2>
          <button
            onClick={() => setShowNewDM(true)}
            className="btn btn-icon btn-ghost"
            title="Yeni mesaj"
            id="messages-new-dm-btn"
          >
            <Plus size={15} />
          </button>
        </div>

        {/* Konuşma listesi */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
          {loading && (
            <div style={{ padding: 16 }}>
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton" style={{ height: 56, marginBottom: 8 }} />
              ))}
            </div>
          )}

          {!loading && conversations.length === 0 && (
            <div
              style={{
                padding: '32px 16px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: 13,
              }}
            >
              <MessageSquare size={32} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
              <p>Henüz konuşma yok.</p>
              <p>Yeni bir mesaj başlat!</p>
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
                id={`conv-item-${conv.id}`}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 10px',
                  borderRadius: 8,
                  background: isActive ? 'var(--sidebar-active)' : 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  marginBottom: 2,
                  transition: 'all 0.15s',
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 13,
                    fontWeight: 700,
                    color: '#0c0a09',
                    flexShrink: 0,
                  }}
                >
                  {getInitials(otherName)}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {otherName}
                  </div>
                  {conv.lastMessage && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {conv.lastMessage}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sağ panel — mesaj penceresi */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {activeConv && activeConvId ? (
          <ConversationView
            conversationId={activeConvId}
            conversation={activeConv}
            userId={userId}
            userName={userName}
          />
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              color: 'var(--text-muted)',
            }}
          >
            <MessageSquare size={56} style={{ opacity: 0.3 }} />
            <p style={{ fontSize: 16, fontWeight: 600 }}>Bir konuşma seç</p>
            <p style={{ fontSize: 14 }}>veya yeni bir mesaj başlat</p>
            <button
              onClick={() => setShowNewDM(true)}
              className="btn btn-primary"
              id="messages-start-dm-btn"
            >
              <Plus size={16} /> Yeni Mesaj
            </button>
          </div>
        )}
      </div>

      {/* Yeni DM Modal */}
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

// ===== CONVERSATION VIEW =====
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
      {/* Header */}
      <div
        style={{
          padding: '14px 20px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #f59e0b, #d97706)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 700,
            color: '#0c0a09',
          }}
        >
          {getInitials(otherName)}
        </div>
        <span style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '1rem' }}>
          {otherName}
        </span>
      </div>

      {/* Mesajlar */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
        {messages.map((msg) => {
          const isOwn = msg.senderId === userId;
          return (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                justifyContent: isOwn ? 'flex-end' : 'flex-start',
                marginBottom: 10,
              }}
            >
              <div
                style={{
                  maxWidth: '70%',
                  padding: '10px 14px',
                  borderRadius: isOwn ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                  background: isOwn
                    ? 'var(--accent-primary)'
                    : 'var(--bg-elevated)',
                  color: isOwn ? '#0c0a09' : 'var(--text-primary)',
                  fontSize: 14,
                  lineHeight: 1.5,
                  wordBreak: 'break-word',
                  boxShadow: isOwn ? '0 2px 12px var(--accent-primary-glow)' : 'none',
                }}
              >
                <p>{msg.content}</p>
                <p
                  style={{
                    fontSize: 10,
                    marginTop: 4,
                    opacity: 0.7,
                    textAlign: 'right',
                  }}
                >
                  {msg.createdAt?.toDate ? formatTimestamp(msg.createdAt.toDate()) : ''}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div
        style={{
          padding: '12px 20px',
          borderTop: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          gap: 10,
          alignItems: 'flex-end',
        }}
      >
        <input
          type="text"
          placeholder={`${otherName} ile mesajlaş...`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendMessage()}
          className="input"
          style={{ flex: 1 }}
          id="dm-chat-input"
          maxLength={1000}
        />
        <button
          onClick={sendMessage}
          className="btn btn-primary"
          disabled={!input.trim() || sending}
          id="dm-chat-send-btn"
        >
          <Send size={16} />
        </button>
      </div>
    </>
  );
}

// ===== NEW DM MODAL =====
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
      // Önce varolan konuşmayı kontrol et
      const existingQ = query(
        collection(db, 'conversations'),
        where('participants', 'array-contains', userId)
      );
      const existingSnap = await getDocs(existingQ);
      const existing = existingSnap.docs.find((d) => {
        const data = d.data();
        return data.participants.includes(email);
      });

      if (existing) {
        onConversationCreated(existing.id);
        return;
      }

      // Yeni konuşma oluştur
      const convRef = await addDoc(collection(db, 'conversations'), {
        participants: [userId, email],
        participantNames: { [userId]: userName, [email]: email },
        participantPhotos: {},
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
      });

      onConversationCreated(convRef.id);
    } catch (e) {
      setError('Konuşma başlatılamadı. Lütfen tekrar deneyin.');
    } finally {
      setLoading(false);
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
    >
      <div
        className="glass animate-fade-in-up"
        style={{
          width: '100%',
          maxWidth: 380,
          borderRadius: 18,
          padding: '28px 24px',
          border: '1px solid var(--border-default)',
        }}
      >
        <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.1rem', fontWeight: 800, marginBottom: 4 }}>
          Yeni Mesaj Başlat
        </h2>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
          Kullanıcının Google e-posta adresini gir.
        </p>

        <input
          type="email"
          placeholder="ornek@gmail.com"
          value={recipientEmail}
          onChange={(e) => { setRecipientEmail(e.target.value); setError(''); }}
          onKeyDown={(e) => e.key === 'Enter' && handleStart()}
          className="input"
          autoFocus
          id="new-dm-email-input"
        />

        {error && (
          <p style={{ fontSize: 13, color: 'var(--color-danger)', marginTop: 8 }}>{error}</p>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button onClick={onClose} className="btn btn-ghost" style={{ flex: 1 }}>İptal</button>
          <button
            onClick={handleStart}
            className="btn btn-primary"
            style={{ flex: 2 }}
            disabled={!recipientEmail.trim() || loading}
            id="new-dm-start-btn"
          >
            {loading ? 'Başlatılıyor...' : 'Mesaj Başlat'}
          </button>
        </div>
      </div>
    </div>
  );
}
