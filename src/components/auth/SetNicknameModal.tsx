'use client';

import { useState, useEffect } from 'react';
import { doc, updateDoc, getDocs, collection, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSession } from 'next-auth/react';
import { UserCircle, Terminal, ArrowRight, Loader } from 'lucide-react';
import { toast } from 'sonner';

export default function SetNicknameModal() {
  const { data: session, update } = useSession();
  const [nickname, setNickname] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [availability, setAvailability] = useState<'idle'|'checking'|'available'|'taken'>('idle');

  // Regex rules
  const isValidSyntax = (val: string) => /^[a-z0-9_ğüşöçı]+$/.test(val) && val.length >= 3 && val.length <= 20;

  // Real-time unique check using simple debounce
  useEffect(() => {
    const nick = nickname.trim().toLowerCase();
    
    // Clear state if empty or invalid syntax
    if (!nick || !isValidSyntax(nick)) {
      setAvailability('idle');
      setError('');
      return;
    }

    setAvailability('checking');
    setError('');

    const timer = setTimeout(async () => {
      try {
        const q = query(collection(db, 'users'), where('nickname', '==', nick));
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
    if (availability !== 'available') {
      if (availability === 'taken') setError('Bu takma ad kullanımda. Lütfn değiştirin.');
      else setError('Geçerli bir takma ad girin (Örn: mustafa_01). Boşluk bırakmayınız.');
      return;
    }
    
    let nick = nickname.trim().toLowerCase();
    setLoading(true);

    try {
      // Çift Güvenlik (Submit Anında Son Kontrol)
      const q = query(collection(db, 'users'), where('nickname', '==', nick));
      const snap = await getDocs(q);
      if (!snap.empty && snap.docs[0].id !== session.user.id) {
        setError('Tüh! Bu ad saniyeler önce başkası tarafından alındı.');
        setAvailability('taken');
        setLoading(false);
        return;
      }

      // Firestore Güncellemesi
      const userRef = doc(db, 'users', session.user.id);
      await updateDoc(userRef, {
        nickname: nick,
        updatedAt: serverTimestamp()
      });

      // Session Güncellemesi
      await update({ nickname: nick });
      toast.success('Takma adınız başarıyla belirlendi!');
      
      // Güvenlik için sayfayı tamamen yenile (session propogation)
      window.location.reload();

    } catch (err: any) {
      console.error(err);
      setError('Bir hata oluştu, lütfen tekrar deneyin.');
      setLoading(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(5, 5, 5, 0.95)',
      backdropFilter: 'blur(20px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 99999,
      padding: '20px'
    }}>
      <div style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '32px',
        width: '100%',
        maxWidth: '480px',
        padding: '40px',
        boxShadow: '0 40px 80px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center'
      }}>
        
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
          Ses Kulesi'nde Google isminiz yerine bir oyun/topluluk etiketi kullanacaksınız. 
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

        <div style={{ marginTop: '24px', fontSize: '12px', color: 'var(--text-muted)' }}>
          Not: Takma adınız kule komutanları tarafından değiştirilebilir. <br/>Küfürlü veya uygunsuz isim kullanmak yasaktır.
        </div>

      </div>
    </div>
  );
}
