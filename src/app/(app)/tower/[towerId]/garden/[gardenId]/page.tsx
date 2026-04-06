'use client';

import { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useParams, useRouter } from 'next/navigation';
import {
  collection, onSnapshot, query, addDoc, serverTimestamp, limit, doc, orderBy
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { InnerGarden, GardenMessage } from '@/types';
import { Send, Image as ImageIcon, Smile, Paperclip, MoreVertical, Trash2, Shield, ArrowLeft, MessageSquare, Castle, Leaf, Users, Sparkles, Flower2, ChevronLeft, Info } from 'lucide-react';
import Link from 'next/link';
import { getInitials, formatTimestamp } from '@/lib/utils';
import { useTower } from '@/providers/TowerProvider';
import { isSuper, getRoleColor } from '@/lib/roles';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';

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
  const [userMember, setUserMember] = useState<any>(null);
  const userRole = userMember?.role;

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveTowerId(towerId);
    
    // Fetch user role
    if (session?.user?.id || session?.user?.email) {
      const userId = session.user.id || session.user.email || '';
      const memberId = `${towerId}_${userId}`;
      const unsub = onSnapshot(doc(db, 'towerMembers', memberId), (snap) => {
        if (snap.exists()) setUserMember(snap.data());
      });
      return () => unsub();
    }
  }, [towerId, gardenId, setActiveTowerId, session]);

  // Bahçe bilgilerini ve mesajları getir
  useEffect(() => {
    const gardenRef = doc(db, 'innerGardens', gardenId);
    const unsubGarden = onSnapshot(gardenRef, (snap) => {
      if (snap.exists()) {
        setGarden({ id: snap.id, ...snap.data() } as InnerGarden);
      }
    });

    const q = query(
      collection(db, 'innerGardens', gardenId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );

    const unsubMessages = onSnapshot(q, (snap) => {
      const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() })) as GardenMessage[];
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
        padding: '16px 24px', 
        borderBottom: '1px solid var(--border-subtle)', 
        background: 'rgba(255,255,255,0.02)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        backdropFilter: 'blur(12px)',
        zIndex: 10
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Link href={`/tower/${towerId}`} className="btn btn-icon btn-ghost" style={{ width: 40, height: 40, borderRadius: 12 }}>
            <ChevronLeft size={20} />
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ 
              width: 40, 
              height: 40, 
              borderRadius: 12, 
              background: 'rgba(16,185,129,0.1)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              border: '1px solid rgba(16,185,129,0.2)'
            }}>
              <Leaf size={20} color="#10B981" />
            </div>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>{garden?.name}</h2>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>İç Bahçe • {messages.length} mesaj</p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-icon btn-ghost" style={{ width: 40, height: 40 }}><Users size={18} /></button>
          <button className="btn btn-icon btn-ghost" style={{ width: 40, height: 40 }}><Info size={18} /></button>
        </div>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px', position: 'relative' }}>
        <KuleliWaveSilhouette 
          color="#10B981" 
          shadowColor="rgba(16, 185, 129, 0.25)" 
          height="320px"
          opacityMultiplier={1.5}
        />
        <div style={{ maxWidth: 800, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24, position: 'relative', zIndex: 1 }}>
          {/* Garden Intro */}
          <div style={{ textAlign: 'center', padding: '48px 0', borderBottom: '1px solid var(--border-subtle)', marginBottom: 24 }}>
            <Sparkles size={48} color="var(--accent-primary)" style={{ marginBottom: 16, opacity: 0.5 }} />
            <h3 style={{ fontSize: 24, fontWeight: 900, marginBottom: 8 }}>{garden?.name} Bahçesine Hoş Geldin</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>{garden?.description || 'Bu bahçede huzur dolu sohbetler seni bekliyor.'}</p>
          </div>

          {messages.map((msg, i) => {
            const isMe = msg.senderId === (session?.user?.id || session?.user?.email);
            const showAvatar = i === 0 || messages[i - 1].senderId !== msg.senderId;

            return (
              <div key={msg.id} style={{ 
                display: 'flex', 
                gap: 16, 
                flexDirection: isMe ? 'row-reverse' : 'row',
                alignItems: 'flex-start'
              }}>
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
                        {getInitials(msg.senderName)}
                      </div>
                    </Link>
                  )}
                </div>
                <div style={{ 
                  maxWidth: '70%', 
                  display: 'flex', 
                  flexDirection: 'column',
                  alignItems: isMe ? 'flex-end' : 'flex-start'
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
                        onMouseEnter={(e: any) => (e.currentTarget.style.textDecoration = 'underline')}
                        onMouseLeave={(e: any) => (e.currentTarget.style.textDecoration = 'none')}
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
                  <div style={{ 
                    padding: '12px 16px', 
                    borderRadius: 18,
                    borderTopLeftRadius: !isMe && showAvatar ? 4 : 18,
                    borderTopRightRadius: isMe && showAvatar ? 4 : 18,
                    background: isMe ? 'var(--accent-primary)' : 'rgba(255,255,255,0.05)',
                    color: isMe ? '#000' : '#fff',
                    fontSize: 14,
                    lineHeight: 1.5,
                    boxShadow: isMe ? '0 4px 12px rgba(245,158,11,0.2)' : 'none'
                  }}>
                    {msg.content}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Area */}
      <div style={{ 
        padding: '24px', 
        background: 'linear-gradient(to top, var(--bg-primary) 0%, transparent 100%)',
        zIndex: 10
      }}>
        <form 
          onSubmit={sendMessage}
          style={{ 
            maxWidth: 800, 
            margin: '0 auto',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: (userRole === 'harbis' && !isSuper(session?.user?.email)) ? 'rgba(239,68,68,0.05)' : 'rgba(255,255,255,0.03)',
            padding: '8px 8px 8px 16px',
            borderRadius: 24,
            border: (userRole === 'harbis' && !isSuper(session?.user?.email)) ? '1px solid rgba(239,68,68,0.2)' : '1px solid var(--border-subtle)',
            backdropFilter: 'blur(12px)'
          }}
        >
          <input 
            type="text" 
            placeholder={(userRole === 'harbis' && !isSuper(session?.user?.email)) ? "Cezalı olduğunuz için mesaj gönderemezsiniz." : `${garden?.name} bahçesine bir şeyler yaz...`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending || (userRole === 'harbis' && !isSuper(session?.user?.email))}
            style={{ 
              flex: 1, 
              background: 'transparent', 
              border: 'none', 
              outline: 'none',
              color: (userRole === 'harbis' && !isSuper(session?.user?.email)) ? '#EF4444' : '#fff',
              fontSize: 14,
              padding: '8px 0',
              cursor: (userRole === 'harbis' && !isSuper(session?.user?.email)) ? 'not-allowed' : 'text'
            }}
          />
          <button 
            type="submit"
            disabled={!input.trim() || sending || (userRole === 'harbis' && !isSuper(session?.user?.email))}
            className="btn btn-primary btn-icon"
            style={{ 
              width: 42, 
              height: 42, 
              borderRadius: '50%',
              background: (userRole === 'harbis' && !isSuper(session?.user?.email)) ? 'rgba(239,68,68,0.2)' : (input.trim() ? '#10B981' : 'rgba(255,255,255,0.05)'),
              border: 'none',
              boxShadow: (input.trim() && userRole !== 'harbis') ? '0 4px 12px rgba(16,185,129,0.3)' : 'none',
              cursor: (userRole === 'harbis' && !isSuper(session?.user?.email)) ? 'not-allowed' : 'pointer'
            }}
          >
            <Send size={18} color={(userRole === 'harbis' && !isSuper(session?.user?.email)) ? '#EF4444' : (input.trim() ? '#fff' : 'rgba(255,255,255,0.2)')} />
          </button>
        </form>
        <p style={{ textAlign: 'center', fontSize: 10, color: 'var(--text-muted)', marginTop: 12 }}>
          {userRole === 'harbis' ? <span style={{ color: '#EF4444' }}>Harbiş cezası altındasınız.</span> : 'İç Bahçe sohbete odaklıdır. Sesli odalara dönmek için geri çıkabilirsin.'}
        </p>
      </div>
    </div>
  );
}
