'use client';

import { useState, useEffect, useRef } from 'react';
import { collection, query, orderBy, limit, onSnapshot, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';
import { MessageSquare, Send, Sparkles } from 'lucide-react';
import { formatTimestamp } from '@/lib/utils';

import { isSuper } from '@/lib/roles';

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

  const isHarbis = userRole === 'harbis' && !isSuper(session?.user?.email);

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
    if (!input.trim() || !session || sending || isHarbis) return;
    setSending(true);
    try {
      await addDoc(collection(db, 'towers', towerId, 'foyerMessages'), {
        text: input.trim(),
        senderId: session.user.id || session.user.email,
        senderName: session.user.name,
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
            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px', display: 'flex', gap: '8px' }}>
              <strong>{msg.senderName}</strong>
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
      <div style={{ padding: '16px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
        <div style={{ 
          display: 'flex', 
          gap: '10px', 
          background: isHarbis ? 'rgba(239,68,68,0.05)' : 'var(--bg-elevated)', 
          padding: '6px', 
          borderRadius: '16px', 
          border: isHarbis ? '1px solid rgba(239,68,68,0.2)' : '1px solid var(--border-subtle)',
          opacity: isHarbis ? 0.8 : 1
        }}>
          <input
            type="text"
            placeholder={isHarbis ? "Cezalı olduğunuz için mesaj gönderemezsiniz." : "Kuleye bir selam ver..."}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
            disabled={isHarbis}
            style={{ flex: 1, background: 'transparent', border: 'none', color: isHarbis ? '#EF4444' : 'var(--text-primary)', padding: '0 12px', outline: 'none', fontSize: '13px', cursor: isHarbis ? 'not-allowed' : 'text' }}
          />
          <button 
            onClick={sendMessage}
            disabled={!input.trim() || sending || isHarbis}
            style={{ 
              width: '40px', 
              height: '40px', 
              borderRadius: '12px', 
              background: isHarbis ? '#EF444433' : 'var(--accent-primary)', 
              border: 'none', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              cursor: isHarbis ? 'not-allowed' : 'pointer',
              opacity: !input.trim() || sending || isHarbis ? 0.3 : 1
            }}
          >
            <Send size={18} color={isHarbis ? '#EF4444' : "#000"} />
          </button>
        </div>
      </div>
    </div>
  );
}
