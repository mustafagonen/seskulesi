'use client';

import { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import {
  collection, onSnapshot, query, orderBy, addDoc,
  serverTimestamp, where, getDocs, doc, setDoc, limit
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Conversation, MessageAttachment, PrivateMessage } from '@/types';
import { MessageSquare, Send, Plus, Paperclip, X, Loader2 } from 'lucide-react';
import { formatTimestamp } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { toast } from 'sonner';
import { AttachmentCard } from '@/components/messages/AttachmentCard';
import {
  isAllowedAttachment,
  kindFromMime,
  lastMessagePreview,
  MAX_ATTACHMENTS_PER_MESSAGE,
  formatBytes,
} from '@/lib/messages/attachments';
import { uploadDirectAttachment } from '@/lib/messages/upload';

export default function MessagesPage() {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.nickname || session?.user?.name || 'Kullanıcı';

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [loading, setLoading] = useState(db !== null);
  const [showNewDM, setShowNewDM] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const firestore = db;
    if (!firestore) return;

    let unsub: (() => void) | null = null;
    let fallbackUnsub: (() => void) | null = null;

    const startListener = (useOrder: boolean) => {
      const q = useOrder
        ? query(
            collection(firestore, 'conversations'),
            where('participants', 'array-contains', userId),
            orderBy('lastMessageAt', 'desc')
          )
        : query(
            collection(firestore, 'conversations'),
            where('participants', 'array-contains', userId)
          );

      return onSnapshot(
        q,
        (snap) => {
          const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Conversation[];
          if (!useOrder) {
            data.sort((a, b) => (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0));
          }
          setConversations(data);
          setLoading(false);
        },
        (error: { code?: string }) => {
          if (error.code === 'failed-precondition' && useOrder) {
            if (unsub) unsub();
            fallbackUnsub = startListener(false);
          } else {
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
    <div className={`dm-shell ${activeConvId ? 'has-thread' : ''}`}>
      <aside className="dm-list">
        <header className="dm-list-head">
          <div>
            <h2>Mesajlar</h2>
            <p>Maç içi ve sonrası paylaşımlar</p>
          </div>
          <button type="button" className="dm-icon-btn" onClick={() => setShowNewDM(true)} title="Yeni sohbet">
            <Plus size={18} />
          </button>
        </header>

        <div className="dm-list-body">
          {loading && [1, 2, 3].map((i) => <div key={i} className="dm-skel" />)}
          {!loading && conversations.length === 0 && (
            <div className="dm-empty">
              <MessageSquare size={28} />
              <b>Henüz sohbet yok</b>
              <span>Bir arkadaşınla özel paylaşım başlat.</span>
            </div>
          )}
          {conversations.map((conv) => {
            const otherId = conv.participants.find((p) => p !== userId) || '';
            const otherName = conv.participantNames[otherId] || 'Kullanıcı';
            const isActive = conv.id === activeConvId;
            return (
              <button
                key={conv.id}
                type="button"
                className={`dm-item ${isActive ? 'active' : ''}`}
                onClick={() => setActiveConvId(conv.id)}
              >
                <span className="dm-avatar"><UserAvatar seed={otherId || otherName} name={otherName} /></span>
                <span className="dm-item-text">
                  <b>{otherName}</b>
                  {conv.lastMessage && <i>{conv.lastMessage}</i>}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      <section className="dm-thread">
        {activeConv && activeConvId ? (
          <ConversationView
            conversationId={activeConvId}
            conversation={activeConv}
            userId={userId}
            userName={userName}
            onBack={() => setActiveConvId(null)}
          />
        ) : (
          <div className="dm-idle">
            <div className="dm-idle-mark"><MessageSquare size={34} /></div>
            <h3>Kulis masası</h3>
            <p>Klip, demo, ekran görüntüsü veya ses — 30 MB’a kadar, yerinde oynatılır.</p>
            <button type="button" className="dm-cta" onClick={() => setShowNewDM(true)}>
              <Plus size={16} /> Yeni sohbet
            </button>
          </div>
        )}
      </section>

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

interface PendingFile {
  id: string;
  file: File;
  preview?: string;
}

function ConversationView({
  conversationId,
  conversation,
  userId,
  userName,
  onBack,
}: {
  conversationId: string;
  conversation: Conversation;
  userId: string;
  userName: string;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<PrivateMessage[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [sending, setSending] = useState(false);
  const [upload, setUpload] = useState<{ name: string; kind: string; preview?: string; index: number; total: number; pct: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingFile[]>([]);
  pendingRef.current = pending;

  const otherId = conversation.participants.find((p) => p !== userId) || '';
  const otherName = conversation.participantNames[otherId] || 'Kullanıcı';

  useEffect(() => {
    const firestore = db;
    if (!firestore) return;

    const q = query(
      collection(firestore, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(q, (snap) => {
      setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PrivateMessage).reverse());
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
    return () => unsub();
  }, [conversationId]);

  useEffect(() => () => {
    pendingRef.current.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
  }, []);

  const addFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list);
    const next = [...pending];
    for (const file of incoming) {
      if (next.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
        toast.error(`En fazla ${MAX_ATTACHMENTS_PER_MESSAGE} dosya.`);
        break;
      }
      const err = isAllowedAttachment(file);
      if (err) {
        toast.error(`${file.name}: ${err}`);
        continue;
      }
      const kind = kindFromMime(file.type, file.name);
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}`,
        file,
        preview: kind === 'image' || kind === 'video' ? URL.createObjectURL(file) : undefined,
      });
    }
    setPending(next);
  };

  const removePending = (id: string) => {
    setPending((prev) => {
      const hit = prev.find((p) => p.id === id);
      if (hit?.preview) URL.revokeObjectURL(hit.preview);
      return prev.filter((p) => p.id !== id);
    });
  };

  const sendMessage = async () => {
    const content = input.trim();
    if ((!content && pending.length === 0) || sending) return;
    const firestore = db;
    if (!firestore) {
      toast.error('Firebase bağlantısı kullanılamıyor.');
      return;
    }
    setSending(true);

    try {
      const attachments: MessageAttachment[] = [];
      for (let i = 0; i < pending.length; i++) {
        const item = pending[i];
        const kind = kindFromMime(item.file.type, item.file.name) || 'file';
        setUpload({
          name: item.file.name,
          kind,
          preview: item.preview,
          index: i + 1,
          total: pending.length,
          pct: 4,
        });
        attachments.push(await uploadDirectAttachment({ conversationId }, item.file, (pct) => {
          setUpload((prev) => prev ? { ...prev, pct } : prev);
        }));
      }
      if (attachments.length) setUpload((prev) => prev ? { ...prev, pct: 100, name: 'Sohbete ekleniyor…' } : prev);

      if (attachments.length) {
        const posted = await fetch('/api/messages/post', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            content,
            attachments,
            senderName: userName,
          }),
        });
        const postedBody = await posted.json().catch(() => ({}));
        if (!posted.ok) throw new Error(postedBody.error || 'Mesaj kaydedilemedi.');
      } else {
        await addDoc(collection(firestore, 'conversations', conversationId, 'messages'), {
          conversationId,
          senderId: userId,
          senderName: userName,
          content,
          createdAt: serverTimestamp(),
          read: false,
        });
      }

      await setDoc(
        doc(firestore, 'conversations', conversationId),
        { lastMessage: lastMessagePreview(content, attachments), lastMessageAt: serverTimestamp() },
        { merge: true }
      );

      setInput('');
      pending.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
      setPending([]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Mesaj gönderilemedi.');
    } finally {
      setUpload(null);
      setSending(false);
    }
  };

  const canSend = (input.trim() || pending.length > 0) && !sending;

  return (
    <div
      className={`dm-thread-inner ${dragOver ? 'is-drop' : ''} ${upload ? 'is-uploading' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
      }}
    >
      <header className="dm-thread-head">
        <button type="button" className="dm-back" onClick={onBack}>Geri</button>
        <span className="dm-avatar sm"><UserAvatar seed={otherId || otherName} name={otherName} /></span>
        <div>
          <h3>{otherName}</h3>
          <p>Özel paylaşım · 30 MB</p>
        </div>
      </header>

      <div className="dm-scroll">
        {messages.length === 0 && (
          <div className="dm-thread-empty">
            Görüntü, video, ses veya PDF bırak — sohbette oynatılır.
          </div>
        )}
        {messages.map((msg) => {
          const isOwn = msg.senderId === userId;
          return (
            <div key={msg.id} className={`dm-row ${isOwn ? 'own' : ''}`}>
              <div className={`dm-bubble ${isOwn ? 'own' : ''}`}>
                {msg.attachments?.map((file) => (
                  <AttachmentCard key={file.path || file.url} file={file} own={isOwn} />
                ))}
                {msg.content ? <p>{msg.content}</p> : null}
                <time>
                  {msg.createdAt?.toDate ? formatTimestamp(msg.createdAt.toDate()) : ''}
                </time>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {pending.length > 0 && (
        <div className="dm-pending">
          {pending.map((item) => (
            <div key={item.id} className="dm-chip">
              {item.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.preview} alt="" />
              ) : (
                <b>{item.file.name.slice(0, 18)}</b>
              )}
              <span>{formatBytes(item.file.size)}</span>
              <button type="button" onClick={() => removePending(item.id)} aria-label="Kaldır">
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="dm-composer">
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="image/*,video/*,audio/*,.pdf,.zip,.txt"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button type="button" className="dm-icon-btn" disabled={sending} onClick={() => fileRef.current?.click()} title="Dosya ekle">
          <Paperclip size={18} />
        </button>
        <textarea
          rows={1}
          disabled={sending}
          placeholder={sending ? 'Dosya gönderiliyor…' : `${otherName} — yaz veya dosya bırak`}
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files || []);
            if (files.length) {
              e.preventDefault();
              addFiles(files);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendMessage();
            }
          }}
        />
        <button type="button" className="dm-send" disabled={!canSend} onClick={sendMessage}>
          <Send size={16} />
        </button>
      </div>
      {dragOver && !sending && <div className="dm-drop-hint">Dosyayı bırak · en fazla 30 MB</div>}
      {upload && (
        <div className="room-chat-upload" role="status" aria-live="polite">
          <div className="room-chat-upload-card">
            <div className="room-chat-upload-media">
              {upload.preview && upload.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={upload.preview} alt="" />
              ) : upload.preview && upload.kind === 'video' ? (
                <video src={upload.preview} muted playsInline />
              ) : (
                <Loader2 size={22} className="room-chat-spin" />
              )}
              <span className="room-chat-upload-spin"><Loader2 size={16} /></span>
            </div>
            <b>{upload.kind === 'video' ? 'Video yükleniyor' : upload.kind === 'image' ? 'Görsel yükleniyor' : 'Dosya yükleniyor'}</b>
            <span>{upload.name}</span>
            <div className="room-chat-upload-bar"><i style={{ width: `${upload.pct}%` }} /></div>
            <em>{upload.pct}% · {upload.index}/{upload.total}</em>
          </div>
        </div>
      )}
    </div>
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
    const firestore = db;
    if (!firestore) {
      setError('Firebase bağlantısı kullanılamıyor.');
      return;
    }
    if (email === userId.toLowerCase()) {
      setError('Kendine mesaj gönderemezsin.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const q = query(
        collection(firestore, 'conversations'),
        where('participants', 'array-contains', userId)
      );
      const snap = await getDocs(q);
      const existingConv = snap.docs.find((d) => {
        const participants = d.data().participants as string[];
        return participants.includes(email);
      });
      if (existingConv) {
        onConversationCreated(existingConv.id);
        return;
      }

      const convRef = await addDoc(collection(firestore, 'conversations'), {
        participants: [userId, email],
        participantNames: {
          [userId]: userName,
          [email]: email.split('@')[0],
        },
        participantPhotos: {},
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
        lastMessage: 'Sohbet başladı.',
      });
      onConversationCreated(convRef.id);
    } catch {
      setError('İşlem tamamlanamadı. E-postayı kontrol edip tekrar dene.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dm-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dm-modal-card">
        <h2>Yeni sohbet</h2>
        <p>Karşı tarafın e-postasını yaz.</p>
        <input
          type="email"
          placeholder="ornek@gmail.com"
          value={recipientEmail}
          autoFocus
          onChange={(e) => { setRecipientEmail(e.target.value); setError(''); }}
          onKeyDown={(e) => e.key === 'Enter' && handleStart()}
        />
        {error && <strong>{error}</strong>}
        <div className="dm-modal-actions">
          <button type="button" onClick={onClose}>Vazgeç</button>
          <button type="button" disabled={!recipientEmail.trim() || loading} onClick={handleStart}>
            {loading ? 'Açılıyor…' : 'Başlat'}
          </button>
        </div>
      </div>
    </div>
  );
}
