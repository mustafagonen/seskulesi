'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { doc, setDoc, getDocs, collection, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';
import { UserCircle, Terminal, ArrowRight, Loader, ShieldAlert, CheckCircle, Info } from 'lucide-react';
import { toast } from 'sonner';
import { validateNickname } from '@/lib/user';

export default function SetNicknameModal() {
  const { data: session, update } = useSession();
  const [nickname, setNickname] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [availability, setAvailability] = useState<'idle'|'checking'|'available'|'taken'>('idle');

  // Real-time unique check using simple debounce
  useEffect(() => {
    const nick = nickname.trim();
    
    // 1. Basic Validation First (Length, Restricted, etc.)
    const validation = validateNickname(nick);
    if (!db) {
      queueMicrotask(() => {
        setAvailability('idle');
        setError('Firebase yapılandırması kullanılamıyor.');
      });
      return;
    }
    const firestore = db;
    if (!validation.isValid) {
      queueMicrotask(() => {
        setAvailability('idle');
        setError(validation.error || 'Geçersiz karakterler.');
      });
      return;
    }

    queueMicrotask(() => {
      setAvailability('checking');
      setError('');
    });

    const timer = setTimeout(async () => {
      try {
        const q = query(collection(firestore, 'users'), where('nickname', '==', nick));
        const snap = await getDocs(q);
        
        if (!snap.empty && snap.docs[0].id !== session?.user?.id) {
          setAvailability('taken');
          setError('Bu takma ad zaten kullanılıyor!');
        } else {
          setAvailability('available');
        }
      } catch (err) {
        console.error(err);
      }
    }, 500); // 500ms debounce

    return () => clearTimeout(timer);
  }, [nickname, session]);

  if (!session?.user?.id) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateNickname(nickname);
    if (!validation.isValid) {
      setError(validation.error || 'Lütfen kurallara uygun bir takma ad seçin.');
      return;
    }
    
    if (availability !== 'available') {
      if (availability === 'taken') setError('Bu takma ad kullanımda. Lütfen değiştirin.');
      else setError('Takma ad müsaitlik kontrolü yapılıyor...');
      return;
    }
    
    const nick = nickname.trim();
    if (!db) {
      setError('Firebase yapılandırması kullanılamıyor.');
      return;
    }
    const firestore = db;
    setLoading(true);

    try {
      // Çift Güvenlik (Submit Anında Son Kontrol)
      const q = query(collection(firestore, 'users'), where('nickname', '==', nick));
      const snap = await getDocs(q);
      if (!snap.empty && snap.docs[0].id !== session.user.id) {
        setError('Tüh! Bu ad saniyeler önce başkası tarafından alındı.');
        setAvailability('taken');
        setLoading(false);
        return;
      }

      // Firestore Güncellemesi
      const targetId = session.user.id;
      const userRef = doc(firestore, 'users', targetId);
      
      console.log(`[SetNickname] Saving nickname "${nick}" to users/${targetId}`);
      
      await setDoc(userRef, {
        uid: targetId,
        email: session.user.email,
        displayName: session.user.name,
        nickname: nick,
        updatedAt: serverTimestamp(),
        // Yeni döküman ise default verileri koru
        uniqueId: session.user.uniqueId || `${(session.user.name || 'user').toLowerCase().replace(/\s+/g, '')}#0000`,
      }, { merge: true });

      // Session Güncellemesi (Zorunlu)
      console.log(`[SetNickname] Updating JWT session with nickname: ${nick}`);
      await update({ nickname: nick });
      
      toast.success('Takma adınız başarıyla belirlendi!');
      
      // Güvenlik için 500ms bekle ve sayfayı tamamen yenile
      setTimeout(() => {
        window.location.href = '/'; // Root'a yönlendirerek temiz bir başlangıç sağla
      }, 500);

    } catch (err: unknown) {
      console.error(err);
      setError('Bir hata oluştu, lütfen tekrar deneyin.');
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(5, 5, 5, 0.92)',


        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '20px'
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '28px',
          width: '100%',
          maxWidth: '460px',
          padding: '36px 32px',
          boxShadow: '0 40px 80px rgba(0,0,0,0.5)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',

          transform: 'translateZ(0)',
        }}
      >
        
        <div style={{
          width: 80, height: 80, 
          borderRadius: '24px', 
          background: 'var(--accent-primary-muted)', 
          border: '2px solid var(--accent-primary)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginBottom: '24px'
        }}>
          <UserCircle size={40} color="var(--accent-primary)" />
        </div>

        <h1 style={{ fontSize: '24px', fontWeight: 900, marginBottom: '8px', color: 'var(--text-primary)' }}>
          Takma Adını Belirle
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.6, marginBottom: '32px' }}>
          Ses Kulesi&apos;nde Google isminiz yerine bir oyun/topluluk etiketi kullanacaksınız.
          Lütfen diğer kule üyelerinin sizi tanıyacağı bir lakap girin.
        </p>

        <form onSubmit={handleSubmit} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', left: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
              <Terminal size={18} color="var(--text-muted)" />
            </div>
            <input 
              type="text" 
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="örn: destan_k"
              className="input"
              disabled={loading}
              style={{
                width: '100%',
                padding: '16px 48px 16px 48px',
                fontSize: '16px',
                background: 'var(--bg-elevated)',
                border: error 
                  ? '1px solid var(--color-danger)' 
                  : availability === 'available' 
                    ? '1px solid var(--color-success)'
                    : '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                fontWeight: 600,
                textAlign: 'center',
                transition: 'all 0.2s ease',
              }}
            />
            {/* Real-time Indicator */}
            <div style={{ position: 'absolute', right: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center' }}>
               {availability === 'checking' && <Loader className="spin" size={16} color="var(--accent-primary)" />}
               {availability === 'taken' && <span style={{ color: 'var(--color-danger)', fontSize: 18, fontWeight: 'bold' }}>✗</span>}
               {availability === 'available' && <span style={{ color: 'var(--color-success)', fontSize: 18, fontWeight: 'bold' }}>✓</span>}
            </div>
          </div>

          {error && (
            <p style={{ color: 'var(--color-danger)', fontSize: '13px', fontWeight: 500, margin: 0 }}>
              {error}
            </p>
          )}

          <button 
            type="submit" 
            className="btn btn-primary"
            disabled={!nickname.trim() || loading}
            style={{ padding: '16px', fontSize: '16px', fontWeight: 800, marginTop: '8px' }}
          >
            {loading ? <Loader className="spin" size={20} /> : (
              <>Kuleye Giriş Yap <ArrowRight size={20} /></>
            )}
          </button>
        </form>

        <div style={{ 
          marginTop: '24px', 
          padding: '20px',
          background: 'rgba(255,255,255,0.02)',
          borderRadius: 20,
          width: '100%',
          textAlign: 'left',
          border: '1px solid var(--border-subtle)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, color: 'var(--accent-primary)' }}>
            <ShieldAlert size={18} />
            <h4 style={{ margin: 0, fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 }}>Takma Ad Kuralları</h4>
          </div>
          <ul style={{ padding: 0, margin: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
            <RuleItem text="Uzunluk: 2–32 karakter" />
            <RuleItem text="Küfür, nefret söylemi ve taciz yasaktır 🚫" />
            <RuleItem text="Yetkili/Marka taklidi yasaktır" />
            <RuleItem text="Türkçe ve Unicode karakterler serbest (Uyarı: Bazı sistemlerde sorun çıkabilir)" />
            <RuleItem text="Tamamen boşluklardan oluşamaz" />
            <RuleItem text="Gelecekteki isim değişiklikleri Premium hesaba özeldir 💎" />
          </ul>
        </div>

        <div style={{ marginTop: '20px', fontSize: '11px', color: 'var(--text-muted)', opacity: 0.7 }}>
          Not: Takma adınız kule komutanları tarafından değiştirilebilir.
        </div>

      </motion.div>
    </motion.div>
  );
}
function RuleItem({ text }: { text: string }) {
  return (
    <li style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
       <div style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--accent-primary)', marginTop: 6 }} />
       {text}
    </li>
  );
}
