'use client';

import { useState, useEffect, useRef } from 'react';
import { collection, query, orderBy, limit, onSnapshot, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';
import { MessageSquare, Send, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { formatTimestamp } from '@/lib/utils';

import { isSuper, getRoleLabel, getRoleColor } from '@/lib/roles';

interface FoyerChatProps {
  towerId: string;
  userRole?: string;
}

export function FoyerChat({ towerId, userRole }: FoyerChatProps) {
  const { data: session } = useSession();
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const canAnnounce = isSuper(session?.user?.email) || userRole === 'founder' || userRole === 'commander';

  useEffect(() => {
    const q = query(
      collection(db, 'towers', towerId, 'foyerMessages'),
      orderBy('createdAt', 'asc'),
      limit(50)
    );

    const unsub = onSnapshot(q, (snap) => {
      setMessages(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    });

    return () => unsub();
  }, [towerId]);

  const sendMessage = async () => {
    if (!input.trim() || !session || sending || !canAnnounce) return;
    setSending(true);
    try {
      await addDoc(collection(db, 'towers', towerId, 'foyerMessages'), {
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
      {/* Messages Area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {messages.map((msg) => (
          <div key={msg.id} style={{ alignSelf: msg.senderId === (session?.user?.id || session?.user?.email) ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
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
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px', display: 'flex', gap: '8px' }}>
                  <Link 
                    href={`/profile/${msg.senderId}`} 
                    style={{ 
                      textDecoration: 'none', 
                      color: msg.senderId === (session?.user?.id || session?.user?.email) ? 'var(--accent-primary)' : 'inherit',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                    onMouseEnter={(e: React.MouseEvent<HTMLAnchorElement>) => (e.currentTarget.style.textDecoration = 'underline')}
                    onMouseLeave={(e: React.MouseEvent<HTMLAnchorElement>) => (e.currentTarget.style.textDecoration = 'none')}
                  >
                    {msg.senderName}
                  </Link>
                  {isSuper(msg.senderEmail) && (
                    <span style={{ 
                      fontSize: '10px', 
                      fontWeight: 800, 
                      color: getRoleColor('general', msg.senderEmail), 
                      background: `${getRoleColor('general', msg.senderEmail)}15`,
                      padding: '1px 6px',
                      borderRadius: '4px',
                      border: `1px solid ${getRoleColor('general', msg.senderEmail)}30`,
                      textTransform: 'uppercase'
                    }}>{getRoleLabel(msg.senderRole || 'cadet', msg.senderEmail)}</span>
                  )}
                  <span>{msg.createdAt?.toDate ? formatTimestamp(msg.createdAt.toDate()) : ''}</span>
                </div>
                <div style={{ 
                  padding: '10px 16px', 
                  borderRadius: '12px', 
                  background: msg.senderId === (session?.user?.id || session?.user?.email) ? 'var(--accent-primary-muted)' : 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  border: msg.senderId === (session?.user?.id || session?.user?.email) ? '1px solid var(--accent-primary-muted)' : '1px solid var(--border-subtle)',
                }}>
                  {msg.text}
                </div>
              </>
            )}
          </div>
        ))}
        {messages.length === 0 && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: 0.3, gap: '12px' }}>
             <MessageSquare size={32} />
             <div style={{ textAlign: 'center' }}>
                <p style={{ margin: 0, fontWeight: 700, fontSize: '14px' }}>Kulenin girişindesin.</p>
                <p style={{ margin: 0, fontSize: '12px' }}>İlk merhaba diyen sen ol!</p>
             </div>
          </div>
        )}
        <div ref={scrollRef} />
      </div>

      {/* Input Area */}
      {canAnnounce ? (
        <div style={{ padding: '16px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
          <div style={{ 
            display: 'flex', 
            gap: '10px', 
            background: 'var(--bg-elevated)', 
            padding: '6px', 
            borderRadius: '16px', 
            border: '1px solid var(--border-subtle)',
          }}>
            <input
              type="text"
              placeholder="Kule panosuna duyuru yayınla..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              style={{ flex: 1, background: 'transparent', border: 'none', color: 'var(--text-primary)', padding: '0 12px', outline: 'none', fontSize: '13px' }}
            />
            <button 
              onClick={sendMessage}
              disabled={!input.trim() || sending}
              style={{ 
                width: '40px', 
                height: '40px', 
                borderRadius: '12px', 
                background: 'var(--accent-primary)', 
                border: 'none', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                cursor: 'pointer',
                opacity: !input.trim() || sending ? 0.3 : 1
              }}
            >
              <Send size={18} color="#000" />
            </button>
          </div>
        </div>
      ) : (
        <div style={{ 
          padding: '16px', 
          borderTop: '1px solid var(--border-subtle)', 
          background: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px'
        }}>
          <Sparkles size={16} color="var(--text-muted)" />
          <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 500 }}>
            Sadece yetkililer duyuru yayınlayabilir.
          </span>
        </div>
      )}
    </div>
  );
}
